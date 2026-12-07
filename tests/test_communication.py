import time

from fastapi.testclient import TestClient
import httpx
import pytest

from api import calls, recognition, signing
from api.call_main import app


@pytest.fixture
def client():
    calls.rooms.clear()
    calls.creation_times.clear()
    with TestClient(app, base_url="https://testserver") as value:
        yield value
    calls.rooms.clear()
    calls.creation_times.clear()


def test_preview_home_and_research_routes_require_ticket(client):
    response = client.get("/")
    assert response.status_code == 200 and response.history == []
    assert client.get("/v1/auth/me").status_code == 404
    assert client.post("/v1/recognition/alphabet", json={"right": [[0, 0, 0]] * 21}).status_code == 401
    assert client.post("/v1/signing/translate", json={"sentence": "Hello"}).status_code == 401


def test_recognition_ticket_origin_expiry_and_budget(client, monkeypatch):
    monkeypatch.setattr(recognition, "load_model", lambda: None)
    seat = client.post("/v1/calls/rooms").json()
    headers = {"Authorization": "Bearer " + seat["ticket"]}
    body = {"right": [[0, 0, 0]] * 21}
    assert client.post("/v1/recognition/alphabet", json=body,
                       headers={**headers, "Origin": "https://other.example"}).status_code == 403
    assert client.post("/v1/recognition/alphabet", json=body, headers=headers).json() == {"prediction": None, "score": 0.0}
    participant = calls.rooms[seat["room"]].host
    participant.recognitions.extend([time.time()] * 180)
    assert client.post("/v1/recognition/alphabet", json=body, headers=headers).status_code == 429
    calls.rooms[seat["room"]].expires = 0
    assert client.post("/v1/recognition/alphabet", json=body, headers=headers).status_code == 401


def test_rest_and_websocket_share_translation_budget(client, monkeypatch):
    upstream_calls = []

    async def translate(path, **kwargs):
        upstream_calls.append(path)
        return httpx.Response(200, json={"fps": 30, "frames": [{"Head": [0, 0, 0, 1]}] * 2})

    monkeypatch.setattr(signing, "upstream", translate)
    monkeypatch.setattr(calls, "upstream", translate)
    seat = client.post("/v1/calls/rooms").json()
    headers = {"Authorization": "Bearer " + seat["ticket"]}
    assert client.post("/v1/signing/translate", json={"sentence": "Hello"}, headers=headers).status_code == 200
    path = "wss://testserver/v1/calls/rooms/" + seat["room"] + "/socket"
    with client.websocket_connect(path, subprotocols=["isl-call", seat["ticket"]], headers={"Origin": "https://testserver"}) as socket:
        assert socket.receive_json()["type"] == "presence"
        for _ in range(9):
            socket.send_json({"type": "text", "text": "Hello"})
            assert [socket.receive_json()["type"] for _ in range(4)] == ["caption", "translating", "sequence", "translating"]
        socket.send_json({"type": "text", "text": "One more"})
        assert socket.receive_json()["type"] == "error"
    assert client.post("/v1/signing/translate", json={"sentence": "Hello"}, headers=headers).status_code == 429
    assert len(upstream_calls) == 10


def test_confirmed_sign_text_reaches_both_peers_without_translation(client, monkeypatch):
    async def forbidden(*args, **kwargs):
        raise AssertionError("Confirmed speech must not invoke translation")

    monkeypatch.setattr(calls, "upstream", forbidden)
    host = client.post("/v1/calls/rooms").json()
    path = "/v1/calls/rooms/" + host["room"]
    guest = client.post(path + "/join", json={}).json()
    origin = {"Origin": "https://testserver"}
    with client.websocket_connect("wss://testserver" + path + "/socket", subprotocols=["isl-call", host["ticket"]], headers=dict(origin)) as first:
        first.receive_json()
        with client.websocket_connect("wss://testserver" + path + "/socket", subprotocols=["isl-call", guest["ticket"]], headers=dict(origin)) as second:
            first.receive_json()
            second.receive_json()
            second.send_json({"type": "confirmed_text", "text": "HELLO", "language": "en-IN"})
            message = first.receive_json()
            assert message == second.receive_json()
            assert message["confirmed"] is True and message["from"] == "guest"
            assert message["text"] == "HELLO" and message["language"] == "en-IN" and message["message_id"]
            second.send_json({"type": "confirmed_text", "text": " ", "language": "en-IN"})
            assert second.receive_json()["type"] == "error"
            second.send_json({"type": "confirmed_text", "text": "नमस्ते", "language": "hi-IN"})
            assert first.receive_json()["text"] == "नमस्ते"
            assert second.receive_json()["language"] == "hi-IN"
