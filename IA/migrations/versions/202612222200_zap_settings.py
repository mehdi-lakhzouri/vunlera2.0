"""The OWASP ZAP instance and what its last checks learnt

Revision ID: 0004_zap_settings
Revises: 0003_drop_allowed_providers
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_zap_settings"
down_revision: str | None = "0003_drop_allowed_providers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "zap_settings",
        sa.Column(
            "id",
            sa.SmallInteger(),
            server_default=sa.text("1"),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column("base_url", sa.String(length=300), nullable=False),
        sa.Column("credential_ciphertext", sa.Text(), nullable=False),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "last_status",
            sa.Enum(
                "CONNECTED",
                "DEGRADED",
                "UNREACHABLE",
                "AUTHENTICATION_FAILED",
                "TIMEOUT",
                "UNKNOWN_ERROR",
                name="zap_check_status",
            ),
            nullable=True,
        ),
        sa.Column("last_message", sa.String(length=300), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column("api_key_required", sa.Boolean(), nullable=True),
        sa.Column("last_checked_at", _TIMESTAMP, nullable=True),
        sa.Column("last_success_at", _TIMESTAMP, nullable=True),
        sa.Column("last_failure_at", _TIMESTAMP, nullable=True),
        sa.Column("version", sa.String(length=40), nullable=True),
        sa.Column(
            "add_ons",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("inventory_at", _TIMESTAMP, nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", _TIMESTAMP, server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", _TIMESTAMP, server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("id = 1", name=op.f("ck_zap_settings_single_row")),
        sa.CheckConstraint(
            "timeout_seconds BETWEEN 1 AND 10", name=op.f("ck_zap_settings_timeout")
        ),
        sa.CheckConstraint(
            "(add_ons IS NULL) = (inventory_at IS NULL)", name=op.f("ck_zap_settings_inventory")
        ),
        sa.CheckConstraint("jsonb_typeof(add_ons) = 'array'", name=op.f("ck_zap_settings_add_ons")),
        sa.CheckConstraint(
            "(last_status IS NULL) = (last_checked_at IS NULL)",
            name=op.f("ck_zap_settings_last_check"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_zap_settings")),
    )


def downgrade() -> None:
    op.drop_table("zap_settings")
    op.execute("DROP TYPE zap_check_status")
