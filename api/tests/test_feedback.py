import json
import sqlite3
import subprocess
import sys
from contextlib import closing
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import feedback
import main


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("AGARISNAP_MODEL", raising=False)
    monkeypatch.setenv("AGARISNAP_FEEDBACK_DB", str(tmp_path / "test.sqlite3"))
    with TestClient(main.app) as c:
        yield c


@pytest.fixture()
def sample():
    return {
        "schema_version": 1,
        "model_version": "test-1",
        "request_id": "example-1",
        "tiles": [
            {
                "box": [0.25, 0, 0.5, 1],
                "candidates": [{"tile": "8p", "score": 0.62}, {"tile": "7p", "score": 0.58}],
                "flags": ["disagreement"],
            }
        ],
        "edits": [
            {"index": 0, "kind": "replace", "tile": "7p"},
            {"index": 1, "kind": "insert", "tile": "1z"},
        ],
    }


def jpg(w=160):
    data = BytesIO()
    Image.new("RGB", (w, 80)).save(data, "JPEG", comment=b"private-comment")
    return data.getvalue() + b"private-trailer"


def post(client, sample, image=None, opt_in=True):
    return client.post(
        "/api/feedback",
        headers={"X-AgariSnap-Feedback": "1"} if opt_in else {},
        data={"sample": json.dumps(sample)},
        files={"image": ("ignored.jpg", image or jpg(), "image/jpeg")},
    )


def run(*args):
    return subprocess.run(
        [sys.executable, str(Path(feedback.__file__)), *args], capture_output=True, check=False
    )


def test_save_retry_export_and_delete(client, sample, tmp_path, caplog):
    assert post(client, sample, opt_in=False).status_code == 403
    assert not list(tmp_path.iterdir())
    result = post(client, sample)
    assert result.json() == {"status": "saved"}
    assert result.headers["cache-control"] == "no-store"
    assert post(client, sample).json() == {"status": "duplicate"}
    assert post(client, {**sample, "request_id": "retry"}).json() == {"status": "duplicate"}
    assert client.get("/api/feedback").status_code == 405
    assert "example-1" not in caplog.text
    with closing(sqlite3.connect(tmp_path / "test.sqlite3")) as db:
        [(ident, annotation, image)] = db.execute(
            "SELECT request_id, annotation, jpeg FROM samples"
        )
        assert ident == "example-1"
        assert json.loads(annotation) == sample
        assert b"private" not in image
    assert b"replace[0] 8p->7p" in run("list").stdout
    with ZipFile(BytesIO(run("export", "example-1").stdout)) as z:
        assert len(z.namelist()) == 3
        assert json.loads(z.read("example-1/sample.json")) == sample
        with Image.open(z.open("example-1/tile_0.png")) as tile:
            assert tile.size == (40, 80)
    assert run("delete").returncode != 0
    assert run("delete", "example-1").returncode == 0
    assert b"example-1" not in run("list").stdout


@pytest.mark.parametrize("flag", ["low_confidence", "disagreement"])
def test_confirmation_only_requires_flag_and_saves_original_box(client, sample, tmp_path, flag):
    sample["edits"] = [{"kind": "confirm", "index": 0, "tile": "8p"}]
    sample["tiles"][0]["flags"] = []
    assert post(client, sample).status_code == 422
    assert not list(tmp_path.iterdir())

    sample["tiles"][0]["flags"] = [flag]
    assert post(client, sample).json() == {"status": "saved"}
    assert post(client, sample).json() == {"status": "duplicate"}
    with ZipFile(BytesIO(run("export", sample["request_id"]).stdout)) as z:
        assert json.loads(z.read("example-1/sample.json")) == sample
        assert "example-1/tile_0.png" in z.namelist()


def test_invalid_samples_are_never_stored(client, sample, tmp_path):
    assert post(client, sample, b"not-jpeg").status_code == 415
    assert post(client, sample, jpg(2401)).status_code == 413
    tile = sample["tiles"][0]
    for bad in [
        {"name": "private"},
        {"request_id": "../outside"},
        {"edits": []},
        {"edits": [{"kind": "replace", "index": 0, "tile": "8p"}]},
        {"edits": [{"kind": "confirm", "index": 0, "tile": "7p"}]},
        {"edits": [{"kind": "remove", "index": 1}]},
        {"edits": [{"kind": "insert", "index": 2, "tile": "7p"}]},
        {"edits": [{"kind": "replace", "index": 0, "tile": "unknown"}]},
        {"edits": [{"kind": "remove", "index": 0}] * 2},
        {"tiles": [{**tile, "box": [0.5, 0.1, 0.2, 0.3]}]},
        {"tiles": [{**tile, "flags": ["wrong"]}]},
        {"tiles": [{**tile, "candidates": [{"tile": "8z", "score": 1}]}]},
    ]:
        assert post(client, {**sample, **bad}).status_code == 422
    assert not list(tmp_path.iterdir())


def test_limits_and_unavailable_storage(client, sample, monkeypatch):
    monkeypatch.delenv("AGARISNAP_FEEDBACK_DB")
    assert post(client, sample).status_code == 503
    monkeypatch.setenv("AGARISNAP_FEEDBACK_DB", "/missing/subdir/feedback.db")
    monkeypatch.setattr(main, "PER_MINUTE", 1)
    assert post(client, sample).status_code == 503
    assert post(client, sample).status_code == 429
    assert not main.app.state.attempts
    assert client.get("/api/health").status_code == 200
