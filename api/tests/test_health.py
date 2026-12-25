from fastapi.testclient import TestClient

from main import app


def test_health_does_not_claim_the_model_is_ready(monkeypatch):
    monkeypatch.delenv("AGARISNAP_MODEL", raising=False)
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"status": "ok", "recognition_ready": False}
