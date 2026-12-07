"""Ephemeral two-person test rooms. Run with one Uvicorn worker."""
import asyncio
import base64
from collections import deque
from dataclasses import dataclass, field
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import APIRouter, Header, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from starlette.requests import HTTPConnection

from api.signing import motion_response, upstream

router = APIRouter(prefix="/v1/calls")
ROOM_SECONDS = 3600


@dataclass
class Participant:
    token: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    socket: WebSocket | None = None
    translations: deque = field(default_factory=deque)
    recognitions: deque = field(default_factory=deque)


@dataclass
class CallRoom:
    expires: float = field(default_factory=lambda: time.time() + ROOM_SECONDS)
    host: Participant = field(default_factory=Participant)
    guest: Participant | None = None
    translating: bool = False


rooms: dict[str, CallRoom] = {}
creation_times: deque = deque()


def check_origin(request: HTTPConnection):
    origin = request.headers.get("origin")
    expected = str(request.base_url).rstrip("/").replace("wss://", "https://", 1).replace("ws://", "http://", 1)
    if origin and origin != expected:
        raise HTTPException(403, "Unexpected request origin")


def cleanup():
    for code, room in list(rooms.items()):
        if room.expires <= time.time():
            rooms.pop(code, None)


def get_room(code):
    room = rooms.get(code)
    if room is None or room.expires <= time.time():
        raise HTTPException(404, "This call has ended or the invitation expired")
    return room


def find_participant(token):
    cleanup()
    for room in rooms.values():
        if secrets.compare_digest(room.host.token, token):
            return room.host
        if room.guest and secrets.compare_digest(room.guest.token, token):
            return room.guest
    raise HTTPException(401, "Join a call to continue")


def authorize_call(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Join a call to continue")
    return find_participant(authorization[7:])


def ice_servers():
    servers = [{"urls": ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"]}]
    configured = os.getenv("ICE_SERVERS_JSON")
    if configured:
        servers.extend(json.loads(configured))
    urls = os.getenv("TURN_URLS_JSON")
    secret = os.getenv("TURN_SHARED_SECRET")
    if urls and secret:
        username = f"{int(time.time()) + ROOM_SECONDS}:isl-test"
        password = base64.b64encode(hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()).decode()
        servers.append({"urls": json.loads(urls), "username": username, "credential": password})
    return servers


def seat_response(code, room, participant, role):
    return {"room": code, "ticket": participant.token, "role": role,
            "expires_at": int(room.expires), "ice_servers": ice_servers()}


class Join(BaseModel):
    ticket: str | None = Field(default=None, max_length=64)


@router.post("/rooms", status_code=201)
async def create_room():
    cleanup()
    while creation_times and creation_times[0] < time.time() - 60:
        creation_times.popleft()
    if len(rooms) >= 32 or len(creation_times) >= 12:
        raise HTTPException(429, "Please wait before creating another test call")
    creation_times.append(time.time())
    code = secrets.token_urlsafe(24)
    room = CallRoom()
    rooms[code] = room
    return seat_response(code, room, room.host, "host")


@router.post("/rooms/{code}/join")
async def join_room(code: str, body: Join):
    room = get_room(code)
    if body.ticket and secrets.compare_digest(body.ticket, room.host.token):
        return seat_response(code, room, room.host, "host")
    if room.guest:
        if body.ticket and secrets.compare_digest(body.ticket, room.guest.token):
            return seat_response(code, room, room.guest, "guest")
        raise HTTPException(409, "This call already has two participants")
    room.guest = Participant()
    return seat_response(code, room, room.guest, "guest")


async def send(participant, message):
    if participant and participant.socket:
        try:
            await participant.socket.send_json(message)
        except (RuntimeError, WebSocketDisconnect):
            pass


async def broadcast(room, message):
    await asyncio.gather(send(room.host, message), send(room.guest, message))


@router.post("/rooms/{code}/leave")
async def leave_room(code: str, body: Join):
    room = get_room(code)
    if body.ticket and secrets.compare_digest(body.ticket, room.host.token):
        await broadcast(room, {"type": "ended"})
        rooms.pop(code, None)
    elif room.guest and body.ticket and secrets.compare_digest(body.ticket, room.guest.token):
        guest = room.guest
        room.guest = None
        await send(guest, {"type": "ended"})
        await send(room.host, {"type": "presence", "connected": False})
    else:
        raise HTTPException(403, "Invalid call ticket")
    return {"left": True}


async def sign_text(room, participant, role, text):
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 300:
        await send(participant, {"type": "error", "message": "Enter between 1 and 300 characters"})
        return
    if room.translating:
        await send(participant, {"type": "error", "message": "Please wait before sending another translation"})
        return
    try:
        reserve_translation(participant)
    except HTTPException as error:
        await send(participant, {"type": "error", "message": error.detail})
        return
    room.translating = True
    text = text.strip()
    await broadcast(room, {"type": "caption", "text": text, "from": role})
    await broadcast(room, {"type": "translating", "active": True})
    try:
        sequence = motion_response(await upstream("/api/translate", sentence=text))
        await broadcast(room, {"type": "sequence", "sequence": sequence, "text": text, "from": role})
    except HTTPException as error:
        await broadcast(room, {"type": "error", "message": error.detail})
    finally:
        room.translating = False
        await broadcast(room, {"type": "translating", "active": False})


def reserve_translation(participant):
    stamp = time.time()
    while participant.translations and participant.translations[0] < stamp - 60:
        participant.translations.popleft()
    if len(participant.translations) >= 10:
        raise HTTPException(429, "Please wait before sending another translation")
    participant.translations.append(stamp)


async def confirmed_text(room, participant, role, text, language):
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 300 or language not in {"en-IN", "hi-IN"}:
        await send(participant, {"type": "error", "message": "Enter a confirmed message of 1–300 characters and a supported language"})
        return
    try:
        reserve_translation(participant)
    except HTTPException as error:
        await send(participant, {"type": "error", "message": error.detail})
        return
    await broadcast(room, {"type": "caption", "text": text.strip(), "from": role, "confirmed": True,
                           "language": language, "message_id": secrets.token_urlsafe(16)})


@router.websocket("/rooms/{code}/socket")
async def signaling(websocket: WebSocket, code: str):
    scheme = "https" if websocket.url.scheme == "wss" else "http"
    expected_origin = f"{scheme}://{websocket.url.netloc}"
    protocols = [value.strip() for value in websocket.headers.get("sec-websocket-protocol", "").split(",")]
    try:
        if websocket.headers.get("origin") != expected_origin or len(protocols) != 2 or protocols[0] != "isl-call":
            raise HTTPException(403)
        room = get_room(code)
        token = protocols[1]
        role = "host" if secrets.compare_digest(token, room.host.token) else "guest"
        participant = room.host if role == "host" else room.guest
        if participant is None or not secrets.compare_digest(token, participant.token):
            raise HTTPException(403)
    except HTTPException:
        await websocket.close(code=4403)
        return
    await websocket.accept(subprotocol="isl-call")
    previous = participant.socket
    participant.socket = websocket
    if previous:
        await previous.close(code=4000, reason="This participant opened another call tab")
    peer = room.guest if role == "host" else room.host
    await broadcast(room, {"type": "presence", "connected": bool(peer and peer.socket and room.host.socket and room.guest and room.guest.socket)})
    try:
        while True:
            try:
                message = await asyncio.wait_for(websocket.receive_json(), timeout=25)
            except asyncio.TimeoutError:
                if room.expires <= time.time() or rooms.get(code) is not room:
                    await websocket.send_json({"type": "ended"})
                    break
                await websocket.send_json({"type": "ping"})
                continue
            if rooms.get(code) is not room or room.expires <= time.time():
                await websocket.send_json({"type": "ended"})
                break
            if role == "guest" and room.guest is not participant:
                break
            if not isinstance(message, dict):
                continue
            peer = room.guest if role == "host" else room.host
            kind = message.get("type")
            if kind == "description":
                description = message.get("description", {})
                if (isinstance(description, dict) and description.get("type") in {"offer", "answer"}
                        and isinstance(description.get("sdp"), str) and len(description["sdp"]) <= 131072):
                    await send(peer, {"type": kind, "description": description})
            elif kind == "candidate":
                candidate = message.get("candidate")
                if candidate is None or isinstance(candidate, dict) and len(json.dumps(candidate)) < 16384:
                    await send(peer, {"type": kind, "candidate": candidate})
            elif kind == "text":
                await sign_text(room, participant, role, message.get("text"))
            elif kind == "confirmed_text":
                await confirmed_text(room, participant, role, message.get("text"), message.get("language"))
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        if participant.socket is websocket:
            participant.socket = None
            peer = room.guest if role == "host" else room.host
            await send(peer, {"type": "presence", "connected": False})
