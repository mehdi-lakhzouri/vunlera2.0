"""Scans, prepared and validated before anything can execute them

Revision ID: 0008_scans
Revises: 0007_auth_profiles
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008_scans"
down_revision: str | None = "0007_auth_profiles"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)
_JSON = postgresql.JSONB(astext_type=sa.Text())
_NOW = sa.text("now()")

_TYPE = sa.Enum("DISCOVERY", "BASELINE", "ACTIVE", "FULL", name="scan_type")
_PRESET = sa.Enum("FAST", "BALANCED", "CUSTOM", name="scan_preset")
_STATUS = sa.Enum("DRAFT", "READY", name="scan_status")


def upgrade() -> None:
    op.create_table(
        "scans",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("type", _TYPE, nullable=False),
        sa.Column("preset", _PRESET, nullable=False),
        sa.Column("status", _STATUS, server_default="DRAFT", nullable=False),
        sa.Column("customization", _JSON, nullable=True),
        sa.Column("policy_id", sa.Uuid(), nullable=True),
        sa.Column("auth_profile_id", sa.Uuid(), nullable=True),
        sa.Column("effective_configuration", _JSON, nullable=True),
        sa.Column("configuration_hash", sa.String(length=64), nullable=True),
        sa.Column("validated_at", _TIMESTAMP, nullable=True),
        sa.Column("validated_by", sa.Uuid(), nullable=True),
        sa.Column("archived_at", _TIMESTAMP, nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.Column("updated_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.CheckConstraint(
            "customization IS NULL OR preset = 'CUSTOM'", name=op.f("ck_scans_customization")
        ),
        sa.CheckConstraint(
            "(status = 'DRAFT') = (effective_configuration IS NULL)"
            " AND (status = 'DRAFT') = (configuration_hash IS NULL)"
            " AND (status = 'DRAFT') = (validated_at IS NULL)",
            name=op.f("ck_scans_validated"),
        ),
        sa.ForeignKeyConstraint(
            ["policy_id"],
            ["zap_scan_policies.id"],
            name=op.f("fk_scans_policy_id_zap_scan_policies"),
        ),
        sa.ForeignKeyConstraint(
            ["auth_profile_id"],
            ["auth_profiles.id"],
            name=op.f("fk_scans_auth_profile_id_auth_profiles"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scans")),
    )
    op.create_index("ix_scans_project_id", "scans", ["project_id"])
    op.create_index("ix_scans_target_id_created_at", "scans", ["target_id", "created_at"])


def downgrade() -> None:
    op.drop_table("scans")
    for kind in ("scan_type", "scan_preset", "scan_status"):
        op.execute(f"DROP TYPE {kind}")
