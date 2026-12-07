import os
from functools import lru_cache

import sqlalchemy as sa
from sqlalchemy import event
from sqlalchemy.engine import URL

metadata = sa.MetaData()
users = sa.Table(
    "users", metadata,
    sa.Column("id", sa.String(36), primary_key=True),
    sa.Column("email", sa.String(254)),
    sa.Column("password_hash", sa.Text),
)
sessions = sa.Table(
    "sessions", metadata,
    sa.Column("token_hash", sa.String(64), primary_key=True),
    sa.Column("user_id", sa.String(36)),
    sa.Column("expires_at", sa.BigInteger),
)
rooms = sa.Table(
    "rooms", metadata,
    sa.Column("id", sa.String(36), primary_key=True),
    sa.Column("invite", sa.String(64)),
    sa.Column("host_id", sa.String(36)),
    sa.Column("guest_id", sa.String(36)),
    sa.Column("expires_at", sa.BigInteger),
)


@lru_cache
def database_engine():
    url = os.getenv("DATABASE_URL")
    if not url and os.getenv("POSTGRES_HOST"):
        url = URL.create(
            "postgresql+psycopg", username="isl", password=os.environ["POSTGRES_PASSWORD"],
            host=os.environ["POSTGRES_HOST"], database="isl",
        )
    engine = sa.create_engine(url or "sqlite:///isl.db", pool_pre_ping=True)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")
    return engine

