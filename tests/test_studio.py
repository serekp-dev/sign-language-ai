import sys
from types import SimpleNamespace

from fastapi.testclient import TestClient

from api.main import app
from api.studio import FEATURES, MAX_BYTES, MIN_FRAMES


def test_missing_model_keeps_manual_mode_available(monkeypatch):
    monkeypatch.delenv("STUDIO_SEQUENCE_MODEL", raising=False)
    with TestClient(app) as client:
        response = client.get("/v1/studio/capabilities")
        assert response.status_code == 200
        assert response.json()["sign_language"] == "isl"
        assert response.json()["phrase_model_configured"] is False
        assert response.headers["cache-control"] == "no-store"
        assert client.post("/v1/studio/recognize", json={}).status_code == 503


def test_invalid_requests_never_reach_model(monkeypatch, tmp_path):
    checkpoint = tmp_path / "configured.pt"
    checkpoint.touch()
    monkeypatch.setenv("STUDIO_SEQUENCE_MODEL", str(checkpoint))
    monkeypatch.setenv("APP_ORIGIN", "http://testserver")

    def unexpected(*args):
        raise AssertionError("Invalid requests should not call the model.")

    monkeypatch.setitem(sys.modules, "api.sequence", SimpleNamespace(predict=unexpected))
    path = "/v1/studio/recognize"
    with TestClient(app) as client:
        assert client.post(path, json={}, headers={"Origin": "https://unrelated.example"}).status_code == 403
        assert client.post(path, content="unsupported").status_code == 415
        assert client.post(path, json={"frames": [[0] * (FEATURES - 1)] * MIN_FRAMES}).status_code == 422
        assert client.post(path, json={"frames": [["0"] * FEATURES] * MIN_FRAMES}).status_code == 422
        assert client.post(path, json={"frames": [[9] * FEATURES] * MIN_FRAMES}).status_code == 422
        assert client.post(path, content=b"x" * (MAX_BYTES + 1),
                           headers={"content-type": "application/json"}).status_code == 413


def test_recognition_unknown_and_model_error(monkeypatch, tmp_path):
    checkpoint = tmp_path / "configured.pt"
    checkpoint.touch()
    monkeypatch.setenv("STUDIO_SEQUENCE_MODEL", str(checkpoint))
    frames = [[0.125] * FEATURES] * MIN_FRAMES

    def predict(path, actual_frames):
        assert path == checkpoint
        assert actual_frames == frames
        return None, 0.6

    sequence = SimpleNamespace(predict=predict)
    monkeypatch.setitem(sys.modules, "api.sequence", sequence)
    with TestClient(app) as client:
        response = client.post("/v1/studio/recognize", json={"frames": frames})
        assert response.status_code == 200
        body = response.json()
        assert body["text"] is None
        assert body["score"] == 0.6
        assert isinstance(body["inference_ms"], int) and body["inference_ms"] >= 0
        assert response.headers["cache-control"] == "no-store"

        def unavailable(*args):
            raise ValueError("invalid test checkpoint")

        sequence.predict = unavailable
        assert client.post("/v1/studio/recognize", json={"frames": frames}).status_code == 503
