"""The catalog of active scan policies and its last synchronization

Revision ID: 0006_zap_scan_policies
Revises: 0005_zap_rules
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_zap_scan_policies"
down_revision: str | None = "0005_zap_rules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)

_SYNC_COLUMNS = (
    ("policies_sync_attempted_at", _TIMESTAMP),
    ("policies_sync_error", sa.String(length=300)),
    ("policies_synced_at", _TIMESTAMP),
    ("policies_added", sa.Integer()),
    ("policies_modified", sa.Integer()),
    ("policies_unavailable", sa.Integer()),
    ("policies_zap_version", sa.String(length=40)),
    ("policies_add_ons_hash", sa.String(length=64)),
)


def upgrade() -> None:
    op.create_table(
        "zap_scan_policies",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "source",
            sa.Enum("ADD_ON", "DOCKER_IMAGE", "UNKNOWN", name="zap_policy_source"),
            nullable=False,
        ),
        sa.Column("source_name", sa.String(length=100), nullable=True),
        sa.Column("rules_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("configuration_hash", sa.String(length=64), nullable=False),
        sa.Column("zap_version", sa.String(length=40), nullable=False),
        sa.Column("last_synced_at", _TIMESTAMP, nullable=False),
        sa.Column("unavailable_at", _TIMESTAMP, nullable=True),
        sa.Column(
            "available",
            sa.Boolean(),
            sa.Computed("unavailable_at IS NULL", persisted=True),
            nullable=False,
        ),
        sa.Column("created_at", _TIMESTAMP, nullable=False),
        sa.Column("updated_at", _TIMESTAMP, nullable=False),
        sa.CheckConstraint(
            "(source = 'UNKNOWN') = (source_name IS NULL)", name=op.f("ck_zap_scan_policies_source")
        ),
        sa.CheckConstraint(
            "jsonb_typeof(rules_config) = 'array'", name=op.f("ck_zap_scan_policies_rules_config")
        ),
        sa.CheckConstraint(
            "configuration_hash ~ '^[0-9a-f]{64}$'",
            name=op.f("ck_zap_scan_policies_configuration_hash"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_zap_scan_policies")),
        sa.UniqueConstraint("name", name=op.f("uq_zap_scan_policies_name")),
    )
    for name, kind in _SYNC_COLUMNS:
        op.add_column("zap_settings", sa.Column(name, kind, nullable=True))
    op.create_check_constraint(
        op.f("ck_zap_settings_policies_sync"),
        "zap_settings",
        "policies_sync_attempted_at IS NOT NULL"
        " OR (policies_synced_at IS NULL AND policies_sync_error IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_zap_settings_policies_sync"), "zap_settings", type_="check")
    for name, _ in reversed(_SYNC_COLUMNS):
        op.drop_column("zap_settings", name)
    op.drop_table("zap_scan_policies")
    op.execute("DROP TYPE zap_policy_source")
