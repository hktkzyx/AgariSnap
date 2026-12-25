import time
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import main
from detector import Hit, merge, nms


class Predictor:
    version = "test-1"

    def __call__(self, pixels):
        assert pixels.mode == "RGB"
        return merge(
            [Hit((0.6, 0.1, 0.68, 0.9), {"8p": 0.62})],
            [Hit((0.61, 0.1, 0.69, 0.9), {"7p": 0.58})],
        )


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("AGARISNAP_MODEL", raising=False)
    with TestClient(main.app) as c:
        main.app.state.detector = Predictor()
        yield c


def jpeg(w=128, h=32):
    data = BytesIO()
    Image.new("RGB", (w, h)).save(data, "JPEG")
    return data.getvalue()


def submit(client, data=None, mime="image/jpeg", ident="abc-123"):
    return client.post(
        "/api/recognize",
        data={"request_id": ident},
        files={"image": ("crop.jpg", data if data is not None else jpeg(), mime)},
    )


def test_contract(client, caplog):
    assert client.get("/api/health").json()["recognition_ready"]
    r = submit(client)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert r.json() == {
        "model_version": "test-1",
        "request_id": "abc-123",
        "tiles": [
            {
                "box": [0.6, 0.1, 0.68, 0.9],
                "candidates": [{"tile": "8p", "score": 0.62}, {"tile": "7p", "score": 0.58}],
                "flags": ["disagreement", "low_confidence"],
            }
        ],
    }
    assert submit(client, b"private-image-content").status_code == 415
    assert "private-image-content" not in caplog.text
    assert "abc-123" not in caplog.text


def test_validation(client):
    assert submit(client, mime="image/png").status_code == 415
    assert submit(client, b"\xff\xd8\xffbroken").status_code == 422
    assert submit(client, ident="a" * 65).status_code == 422
    assert submit(client, ident="a b").status_code == 422
    assert submit(client, b"x" * (main.MAX_BYTES + 1)).status_code == 413
    assert submit(client, b"x" * (main.MAX_BODY + 1)).status_code == 413
    assert submit(client, jpeg(4001, 3000)).status_code == 413
    assert client.post("/api/recognize", content=b"no").status_code == 415
    assert (
        client.post("/api/recognize", headers={"content-type": "multipart/form-data"}).status_code
        == 422
    )


def test_limits(client, monkeypatch):
    monkeypatch.setattr(main, "PER_MINUTE", 1)
    assert submit(client).status_code == 200
    assert submit(client).status_code == 429
    main.app.state.detector = None
    r = submit(client)
    assert r.status_code == 503
    assert r.headers["cache-control"] == "no-store"


def test_timeout_holds_slot_until_inference_returns(client, monkeypatch):
    class Slow(Predictor):
        def __call__(self, pixels):
            time.sleep(0.2)
            return []

    main.app.state.detector = Slow()
    monkeypatch.setattr(main, "TIMEOUT", 0.04)
    assert submit(client).status_code == 503
    assert submit(client).status_code == 429


def test_matching():
    left = Hit((0, 0.1, 0.1, 0.9), {"1s": 0.9})
    center = Hit((0.2, 0.1, 0.3, 0.9), {"2s": 0.95})
    right = Hit((0.4, 0.1, 0.5, 0.9), {"3s": 0.94})
    assert nms([right, center, left, center]) == [left, center, right]
    result = merge([left, right], [left, center, right])
    assert [t["candidates"][0]["tile"] for t in result] == ["1s", "2s", "3s"]
    assert [t["flags"] for t in result] == [[], ["low_confidence"], []]
