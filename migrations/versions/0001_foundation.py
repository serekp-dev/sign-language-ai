"""Create accounts, sessions and two-person rooms."""
from alembic import op
import sqlalchemy as sa

revision = "0001_foundation"
down_revision = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("email", sa.String(254), nullable=False, unique=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
    )
    op.create_table(
        "sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
    )
    op.create_table(
        "rooms",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("invite", sa.String(64), nullable=False, unique=True),
        sa.Column("host_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("guest_id", sa.String(36), sa.ForeignKey("users.id")),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
        sa.CheckConstraint("guest_id IS NULL OR guest_id <> host_id"),
    )


def downgrade():
    op.drop_table("rooms")
    op.drop_table("sessions")
    op.drop_table("users")

