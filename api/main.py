import hashlib
import os
import re
import secrets
import time
from pathlib import Path
from uuid import uuid4

import sqlalchemy as sa
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from api.database import database_engine, rooms, sessions, users
from api.call_config import call_destination
from api.studio import router as studio_router

app = FastAPI(title="ISL Connect API", version="0.1.0")
passwords = PasswordHasher()
dummy_hash = passwords.hash(secrets.token_urlsafe())
SESSION_SECONDS = 86400
ROOM_SECONDS = 3600
COOKIE = "isl_session"


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address")
        return value


class Invite(BaseModel):
    code: str = Field(min_length=32, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


def now():
    return int(time.time())


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def check_origin(request: Request):
    origin = request.headers.get("origin")
    expected = os.getenv("APP_ORIGIN", str(request.base_url).rstrip("/"))
    if origin and origin != expected:
        raise HTTPException(403, "Unexpected request origin")


def issue_session(connection, response, user_id):
    token = secrets.token_urlsafe(32)
    connection.execute(sessions.insert().values(
        token_hash=digest(token), user_id=user_id, expires_at=now() + SESSION_SECONDS,
    ))
    response.set_cookie(
        COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="strict",
        secure=os.getenv("SECURE_COOKIES", "1") == "1",
    )


def current_user(isl_session: str | None = Cookie(default=None)):
    if isl_session:
        statement = (
            sa.select(users.c.id, users.c.email)
            .join(sessions, users.c.id == sessions.c.user_id)
            .where(sessions.c.token_hash == digest(isl_session), sessions.c.expires_at > now())
        )
        with database_engine().connect() as connection:
            user = connection.execute(statement).mappings().one_or_none()
        if user:
            return dict(user)
    raise HTTPException(401, "Sign in to continue")


@app.post("/v1/auth/register", status_code=201, dependencies=[Depends(check_origin)])
def register(body: Credentials, response: Response):
    user = {"id": str(uuid4()), "email": body.email}
    password_hash = passwords.hash(body.password)
    try:
        with database_engine().begin() as connection:
            connection.execute(users.insert().values(**user, password_hash=password_hash))
            issue_session(connection, response, user["id"])
    except sa.exc.IntegrityError as error:
        raise HTTPException(409, "This email is already registered") from error
    return user


@app.post("/v1/auth/login", dependencies=[Depends(check_origin)])
def login(body: Credentials, response: Response):
    with database_engine().begin() as connection:
        user = connection.execute(
            sa.select(users).where(users.c.email == body.email)
        ).mappings().one_or_none()
        try:
            passwords.verify(user["password_hash"] if user else dummy_hash, body.password)
        except VerifyMismatchError as error:
            raise HTTPException(401, "Invalid email or password") from error
        if user is None:
            raise HTTPException(401, "Invalid email or password")
        issue_session(connection, response, user["id"])
    return {"id": user["id"], "email": user["email"]}


@app.post("/v1/auth/demo", status_code=201, dependencies=[Depends(check_origin)])
def demo(request: Request, response: Response):
    if (
        os.getenv("LOCAL_DEMO") != "1"
        or request.client is None
        or request.client.host not in {"127.0.0.1", "::1"}
        or request.url.hostname not in {"localhost", "127.0.0.1", "::1"}
    ):
        raise HTTPException(404, "Local demo is disabled")
    user_id = str(uuid4())
    user = {"id": user_id, "email": f"{user_id}@demo.invalid"}
    with database_engine().begin() as connection:
        connection.execute(users.insert().values(**user, password_hash=dummy_hash))
        issue_session(connection, response, user_id)
    return user

@app.get("/v1/auth/me")
def me(user=Depends(current_user)):
    return user


@app.post("/v1/auth/logout", status_code=204, dependencies=[Depends(check_origin)])
def logout(isl_session: str | None = Cookie(default=None)):
    if isl_session:
        with database_engine().begin() as connection:
            connection.execute(sessions.delete().where(sessions.c.token_hash == digest(isl_session)))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE)
    return response


def room_view(room, user_id):
    is_host = room["host_id"] == user_id
    return {
        "id": room["id"],
        "invite": room["invite"] if is_host else None,
        "participants": 1 + int(room["guest_id"] is not None),
        "expires_at": room["expires_at"],
        "role": "host" if is_host else "guest",
    }


@app.post("/v1/rooms", status_code=201, dependencies=[Depends(check_origin)])
def create_room(user=Depends(current_user)):
    room = {
        "id": str(uuid4()), "invite": secrets.token_urlsafe(24), "host_id": user["id"],
        "guest_id": None, "expires_at": now() + ROOM_SECONDS,
    }
    with database_engine().begin() as connection:
        connection.execute(rooms.insert().values(**room))
    return room_view(room, user["id"])


@app.post("/v1/rooms/join", dependencies=[Depends(check_origin)])
def join_room(body: Invite, user=Depends(current_user)):
    user_id = user["id"]
    with database_engine().begin() as connection:
        # Updating the vacant seat atomically prevents two guests from taking it.
        connection.execute(rooms.update().where(
            rooms.c.invite == body.code, rooms.c.expires_at > now(),
            rooms.c.guest_id.is_(None), rooms.c.host_id != user_id,
        ).values(guest_id=user_id))
        room = connection.execute(
            sa.select(rooms).where(rooms.c.invite == body.code)
        ).mappings().one_or_none()
        if room is None or room["expires_at"] <= now():
            raise HTTPException(404, "This invitation is invalid or has expired")
        if user_id not in (room["host_id"], room["guest_id"]):
            raise HTTPException(409, "This room already has two participants")
    return room_view(room, user_id)


@app.get("/v1/rooms/{room_id}")
def get_room(room_id: str, user=Depends(current_user)):
    with database_engine().connect() as connection:
        room = connection.execute(sa.select(rooms).where(
            rooms.c.id == room_id, rooms.c.expires_at > now(),
            sa.or_(rooms.c.host_id == user["id"], rooms.c.guest_id == user["id"]),
        )).mappings().one_or_none()
    if room is None:
        raise HTTPException(404, "Room not found")
    return room_view(room, user["id"])


if os.getenv("LOCAL_DEMO") == "1":
    from api.recognition import router as recognition_router
    from api.signing import router as signing_router

    app.include_router(recognition_router, dependencies=[Depends(check_origin)])
    app.include_router(signing_router, dependencies=[Depends(check_origin)])


@app.get("/video-call", include_in_schema=False)
def video_call(request: Request):
    destination = call_destination(request.url.hostname in {"localhost", "127.0.0.1", "::1"})
    if not destination:
        raise HTTPException(503, "The public video call service has not been configured.")
    return RedirectResponse(destination, headers={"Cache-Control": "no-store"})


web_build = Path(os.environ["APP_WEB_BUILD"]) if os.getenv("APP_WEB_BUILD") else (
    Path(__file__).resolve().parents[1] / "apps" / "web" / "dist"
)
app.state.web_build = web_build
app.include_router(studio_router, dependencies=[Depends(check_origin)])
if web_build.is_dir():
    app.mount("/", StaticFiles(directory=web_build, html=True), name="web")



