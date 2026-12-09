import httpx
import pytest
from fastapi.testclient import TestClient

from api import calls
from api.call_main import app


@pytest.fixture
def client():
    calls.rooms.clear()
    calls.creation_times.clear()
    with TestClient(app, base_url="https://testserver") as value:
        yield value


def test_room_capacity_rejoin_and_private_access(client):
    host = client.post("/v1/calls/rooms").json()
    path = f"/v1/calls/rooms/{host['room']}"
    guest = client.post(path + "/join", json={}).json()
    assert client.post(path + "/join", json={}).status_code == 409
    assert client.post(path + "/join", json={"ticket": guest["ticket"]}).json()["role"] == "guest"
    assert client.post(path + "/leave", json={"ticket": "invalid"}).status_code == 403
    assert client.get("/v1/signing/rest").status_code == 401
    assert client.post("/v1/calls/rooms", headers={"Origin": "https://another.example"}).status_code == 403
    assert client.post(path + "/leave", json={"ticket": host["ticket"]}).status_code == 200
    assert client.post(path + "/join", json={}).status_code == 404


def test_invitation_page_serves_brand_and_keeps_model_files_private(client):
    room = client.post("/v1/calls/rooms").json()["room"]
    invitation = client.get(f"/join/{room}")
    assert invitation.status_code == 200
    assert "ISL Connect" in invitation.text
    assert invitation.headers["cache-control"] == "no-store"
    assert invitation.headers["referrer-policy"] == "no-referrer"
    assert client.get("/join/invalid-code").status_code == 422
    assert client.get("/holistic_landmarker.task").status_code == 404
    assert client.get("/hand_landmarker.task").status_code == 404
    assert client.get("/v1/auth/me").status_code == 404


def test_signaling_and_shared_translation(client, monkeypatch):
    async def translation(path, **kwargs):
        assert path == "/api/translate"
        assert kwargs["sentence"] == "Hello"
        return httpx.Response(200, json={"fps": 30, "frames": [{"Head": [0, 0, 0, 1]}] * 2,
                                         "gloss": "HELLO", "items": []})

    monkeypatch.setattr(calls, "upstream", translation)
    host = client.post("/v1/calls/rooms").json()
    path = f"/v1/calls/rooms/{host['room']}"
    guest = client.post(path + "/join", json={}).json()
    origin = {"Origin": "https://testserver"}
    with client.websocket_connect("wss://testserver" + path + "/socket", subprotocols=["isl-call", host["ticket"]], headers=dict(origin)) as first:
        assert first.receive_json() == {"type": "presence", "connected": False}
        with client.websocket_connect("wss://testserver" + path + "/socket", subprotocols=["isl-call", guest["ticket"]], headers=dict(origin)) as second:
            assert first.receive_json()["connected"] is True
            assert second.receive_json()["connected"] is True
            offer = {"type": "description", "description": {"type": "offer", "sdp": "test SDP"}}
            first.send_json(offer)
            assert second.receive_json() == offer
            second.send_json({"type": "text", "text": "Hello"})
            for channel in (first, second):
                assert channel.receive_json()["text"] == "Hello"
                assert channel.receive_json() == {"type": "translating", "active": True}
                assert channel.receive_json()["sequence"]["gloss"] == "HELLO"
                assert channel.receive_json() == {"type": "translating", "active": False}
        assert first.receive_json() == {"type": "presence", "connected": False}


def test_expiry_revokes_signing_access(client):
    host = client.post("/v1/calls/rooms").json()
    calls.rooms[host["room"]].expires = 0
    headers = {"Authorization": "Bearer " + host["ticket"]}
    assert client.get("/v1/signing/rest", headers=headers).status_code == 401
    assert client.post(f"/v1/calls/rooms/{host['room']}/join", json={}).status_code == 404
