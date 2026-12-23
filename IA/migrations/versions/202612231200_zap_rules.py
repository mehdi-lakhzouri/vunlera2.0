"""The catalog of ZAP scan rules and its last synchronization

Revision ID: 0005_zap_rules
Revises: 0004_zap_settings
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_zap_rules"
down_revision: str | None = "0004_zap_settings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)
_LIST = postgresql.JSONB(astext_type=sa.Text())
_EMPTY = sa.text("'[]'")

_INDEXED = ("plugin_id", "rule_type", "risk", "cwe_id", "add_on_id")
_SYNC_COLUMNS = (
    ("rules_sync_attempted_at", _TIMESTAMP),
    ("rules_sync_error", sa.String(length=300)),
    ("rules_synced_at", _TIMESTAMP),
    ("rules_added", sa.Integer()),
    ("rules_modified", sa.Integer()),
    ("rules_unavailable", sa.Integer()),
    ("rules_zap_version", sa.String(length=40)),
    ("rules_documentation_version", sa.String(length=40)),
)


def upgrade() -> None:
    op.create_table(
        "zap_rules",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("plugin_id", sa.Integer(), nullable=False),
        sa.Column("alert_ref", sa.String(length=40), nullable=False),
        sa.Column("rule_type", sa.Enum("ACTIVE", "PASSIVE", name="zap_rule_type"), nullable=False),
        sa.Column("plugin_name", sa.String(length=300), nullable=False),
        sa.Column("name", sa.String(length=300), nullable=False),
        sa.Column("maturity", sa.String(length=20), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("solution", sa.Text(), nullable=True),
        sa.Column(
            "risk",
            sa.Enum("HIGH", "MEDIUM", "LOW", "INFORMATIONAL", name="zap_risk"),
            nullable=True,
        ),
        sa.Column("cwe_id", sa.Integer(), nullable=True),
        sa.Column("wasc_id", sa.Integer(), nullable=True),
        sa.Column("reference_urls", _LIST, server_default=_EMPTY, nullable=False),
        sa.Column("tags", _LIST, server_default=_EMPTY, nullable=False),
        sa.Column("add_on_id", sa.String(length=100), nullable=True),
        sa.Column("documentation_url", sa.String(length=300), nullable=True),
        sa.Column("help_url", sa.String(length=300), nullable=True),
        sa.Column("documentation_version", sa.String(length=40), nullable=True),
        sa.Column("zap_version", sa.String(length=40), nullable=False),
        sa.Column("add_on_version", sa.String(length=40), nullable=True),
        sa.Column("last_synced_at", _TIMESTAMP, nullable=False),
        sa.Column("unavailable_at", _TIMESTAMP, nullable=True),
        sa.Column("created_at", _TIMESTAMP, nullable=False),
        sa.Column("updated_at", _TIMESTAMP, nullable=False),
        sa.CheckConstraint("plugin_id >= 0", name=op.f("ck_zap_rules_plugin_id")),
        sa.CheckConstraint(
            "alert_ref = plugin_id::text OR alert_ref LIKE plugin_id::text || '-%'",
            name=op.f("ck_zap_rules_alert_ref"),
        ),
        sa.CheckConstraint("cwe_id > 0", name=op.f("ck_zap_rules_cwe_id")),
        sa.CheckConstraint("wasc_id > 0", name=op.f("ck_zap_rules_wasc_id")),
        sa.CheckConstraint(
            "jsonb_typeof(reference_urls) = 'array'", name=op.f("ck_zap_rules_reference_urls")
        ),
        sa.CheckConstraint("jsonb_typeof(tags) = 'array'", name=op.f("ck_zap_rules_tags")),
        sa.CheckConstraint(
            "(documentation_url IS NULL) = (documentation_version IS NULL)",
            name=op.f("ck_zap_rules_documentation"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_zap_rules")),
        sa.UniqueConstraint("alert_ref", name=op.f("uq_zap_rules_alert_ref")),
    )
    for column in _INDEXED:
        op.create_index(op.f(f"ix_zap_rules_{column}"), "zap_rules", [column])

    for name, kind in _SYNC_COLUMNS:
        op.add_column("zap_settings", sa.Column(name, kind, nullable=True))
    op.create_check_constraint(
        op.f("ck_zap_settings_rules_sync"),
        "zap_settings",
        "rules_sync_attempted_at IS NOT NULL"
        " OR (rules_synced_at IS NULL AND rules_sync_error IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_zap_settings_rules_sync"), "zap_settings", type_="check")
    for name, _ in reversed(_SYNC_COLUMNS):
        op.drop_column("zap_settings", name)
    op.drop_table("zap_rules")
    op.execute("DROP TYPE zap_risk")
    op.execute("DROP TYPE zap_rule_type")
