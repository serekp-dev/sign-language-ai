from concurrent.futures import ThreadPoolExecutor
import os
from threading import Barrier
from uuid import uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
import sqlalchemy as sa

from api.database import database_engine, rooms
from api.main import app


@pytest.fixture(scope="module", autouse=True)
def migrated_database(tmp_path_factory):
    with pytest.MonkeyPatch.context() as patch:
        path = tmp_path_factory.mktemp("data") / "test.db"
        patch.setenv("DATABASE_URL", os.getenv("TEST_DATABASE_URL") or f"sqlite:///{path.as_posix()}")
        database_engine.cache_clear()
        command.upgrade(Config("alembic.ini"), "head")
        yield
        database_engine().dispose()
        database_engine.cache_clear()


def member():
    client = TestClient(app, base_url="https://testserver")
    credentials = {"email": f"{uuid4()}@example.com", "password": "long test password"}
    response = client.post("/v1/auth/register", json=credentials)
    assert response.status_code == 201, response.text
    return client, credentials


def test_session_lifecycle():
    client, credentials = member()
    assert client.get("/v1/auth/me").json()["email"] == credentials["email"]
    assert client.post("/v1/auth/register", json=credentials).status_code == 409
    assert client.post("/v1/auth/logout").status_code == 204
    assert client.get("/v1/auth/me").status_code == 401
    assert client.post("/v1/auth/login", json={**credentials, "password": "incorrect password"}).status_code == 401
    assert client.post("/v1/auth/login", json=credentials).status_code == 200


def test_room_membership_and_rejoin():
    host, _ = member()
    guest, _ = member()
    outsider, _ = member()
    response = host.post("/v1/rooms")
    assert response.status_code == 201
    room = response.json()
    path = "/v1/rooms/" + room["id"]
    join = {"code": room["invite"]}
    assert outsider.get(path).status_code == 404
    assert guest.post("/v1/rooms/join", json=join).json()["invite"] is None
    assert guest.post("/v1/rooms/join", json=join).json()["participants"] == 2
    assert host.get(path).json()["participants"] == 2
    assert outsider.post("/v1/rooms/join", json=join).status_code == 409


def test_expiry_and_origin():
    host, _ = member()
    guest, _ = member()
    assert host.post("/v1/rooms", headers={"Origin": "https://other.example"}).status_code == 403
    room = host.post("/v1/rooms").json()
    with database_engine().begin() as connection:
        connection.execute(rooms.update().where(rooms.c.id == room["id"]).values(expires_at=1))
    assert guest.post("/v1/rooms/join", json={"code": room["invite"]}).status_code == 404


def test_concurrent_guest_admission():
    host, _ = member()
    first, _ = member()
    second, _ = member()
    code = host.post("/v1/rooms").json()["invite"]
    barrier = Barrier(2)

    def join(client):
        barrier.wait(timeout=5)
        return client.post("/v1/rooms/join", json={"code": code}).status_code

    with ThreadPoolExecutor(max_workers=2) as workers:
        assert sorted(workers.map(join, [first, second])) == [200, 409]

