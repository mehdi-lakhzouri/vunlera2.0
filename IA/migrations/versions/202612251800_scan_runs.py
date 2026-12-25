"""Execution of the scans: state, resources and alerts

Revision ID: 0009_scan_runs
Revises: 0008_scans
"""

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_scan_runs"
down_revision: str | None = "0008_scans"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)
_JSON = postgresql.JSONB(astext_type=sa.Text())

_BEFORE = ("DRAFT", "READY")
_AFTER = (
    *_BEFORE,
    "QUEUED",
    "RUNNING",
    "CANCEL_REQUESTED",
    "COMPLETED",
    "FAILED",
    "CANCELLED",
    "TIMEOUT",
)
_STEP = postgresql.ENUM(
    "PREPARING",
    "TRADITIONAL_SPIDER",
    "CLIENT_SPIDER",
    "PASSIVE_SCAN",
    "COLLECTING",
    "CLEANING",
    name="scan_step",
)
_ERROR = postgresql.ENUM(
    "CONFIGURATION_ALTERED",
    "NOT_ALLOWED",
    "ZAP_BUSY",
    "ZAP_IN_USE",
    "ZAP_NOT_CLEAN",
    "TARGET_UNREACHABLE",
    "NETWORK_NOT_RESTRICTED",
    "NETWORK_NOT_VERIFIED",
    "AUTHORIZATION_EXPIRED",
    "BROWSER_UNAVAILABLE",
    "OUT_OF_SCOPE",
    "ANALYSIS_UNFINISHED",
    "STOP_NOT_CONFIRMED",
    "ZAP_ERROR",
    "WORKER_LOST",
    "INTERNAL_ERROR",
    name="scan_error",
)
_RISK: sa.types.TypeEngine[str] = postgresql.ENUM(
    "HIGH", "MEDIUM", "LOW", "INFORMATIONAL", name="zap_risk", create_type=False
)
_ON_ZAP = "status IN ('QUEUED', 'RUNNING', 'CANCEL_REQUESTED')"
_NOT_STARTED = "status IN ('DRAFT', 'READY')"
_CHECKS = {
    "finished": f"(finished_at IS NULL) = ({_NOT_STARTED} OR {_ON_ZAP})",
    "authorized": f"(authorized_until IS NULL) = ({_NOT_STARTED})",
    "error": "(error IS NOT NULL) = (status IN ('FAILED', 'TIMEOUT'))",
    "progress": "progress BETWEEN 0 AND 100",
}
_VALIDATED = (
    "(status = 'DRAFT') = (effective_configuration IS NULL)"
    " AND (status = 'DRAFT') = (configuration_hash IS NULL)"
    " AND (status = 'DRAFT') = (validated_at IS NULL)"
)


def _columns() -> list[sa.Column[Any]]:
    return [
        sa.Column("step", _STEP, nullable=True),
        sa.Column("progress", sa.SmallInteger(), nullable=True),
        sa.Column("summary", _JSON, nullable=True),
        sa.Column("error", _ERROR, nullable=True),
        sa.Column("authorized_until", _TIMESTAMP, nullable=True),
        sa.Column("started_by", sa.Uuid(), nullable=True),
        sa.Column("cancel_requested_at", _TIMESTAMP, nullable=True),
        sa.Column("queued_at", _TIMESTAMP, nullable=True),
        sa.Column("started_at", _TIMESTAMP, nullable=True),
        sa.Column("heartbeat_at", _TIMESTAMP, nullable=True),
        sa.Column("finished_at", _TIMESTAMP, nullable=True),
    ]


def _replace_status(values: tuple[str, ...]) -> None:
    """A value added to a type cannot be used in the same transaction: a new type can."""
    op.drop_constraint(op.f("ck_scans_validated"), "scans", type_="check")
    op.execute("ALTER TABLE scans ALTER COLUMN status DROP DEFAULT")
    op.execute("ALTER TYPE scan_status RENAME TO scan_status_old")
    op.execute(f"CREATE TYPE scan_status AS ENUM ({', '.join(f"'{v}'" for v in values)})")
    op.execute(
        "ALTER TABLE scans ALTER COLUMN status TYPE scan_status USING status::text::scan_status"
    )
    op.execute("ALTER TABLE scans ALTER COLUMN status SET DEFAULT 'DRAFT'")
    op.execute("DROP TYPE scan_status_old")
    op.create_check_constraint(op.f("ck_scans_validated"), "scans", _VALIDATED)


def upgrade() -> None:
    _replace_status(_AFTER)
    for kind in (_STEP, _ERROR):
        kind.create(op.get_bind())
    for column in _columns():
        op.add_column("scans", column)
    for name, condition in _CHECKS.items():
        op.create_check_constraint(op.f(f"ck_scans_{name}"), "scans", condition)
    op.create_index(
        "uq_scans_on_zap",
        "scans",
        [sa.text("(true)")],
        unique=True,
        postgresql_where=sa.text(_ON_ZAP),
    )

    op.create_table(
        "scan_resources",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("scan_id", sa.Uuid(), nullable=False),
        sa.Column(
            "source",
            sa.Enum("TRADITIONAL_SPIDER", "CLIENT_SPIDER", name="scan_resource_source"),
            nullable=False,
        ),
        sa.Column("url", sa.String(length=600), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=True),
        sa.Column("status_code", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(
            ["scan_id"],
            ["scans.id"],
            name=op.f("fk_scan_resources_scan_id_scans"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scan_resources")),
    )
    op.create_index("ix_scan_resources_scan_id_url", "scan_resources", ["scan_id", "url"])

    op.create_table(
        "scan_alerts",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("scan_id", sa.Uuid(), nullable=False),
        sa.Column("plugin_id", sa.Integer(), nullable=False),
        sa.Column("alert_ref", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=300), nullable=False),
        sa.Column("risk", _RISK, nullable=False),
        sa.Column(
            "confidence",
            sa.Enum(
                "FALSE_POSITIVE",
                "LOW",
                "MEDIUM",
                "HIGH",
                "CONFIRMED",
                name="scan_alert_confidence",
            ),
            nullable=False,
        ),
        sa.Column("cwe_id", sa.Integer(), nullable=True),
        sa.Column("wasc_id", sa.Integer(), nullable=True),
        sa.Column("url", sa.String(length=600), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=False),
        sa.Column("param", sa.String(length=300), nullable=True),
        sa.Column("evidence", sa.String(length=600), nullable=True),
        sa.Column("details", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["scan_id"],
            ["scans.id"],
            name=op.f("fk_scan_alerts_scan_id_scans"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scan_alerts")),
    )
    op.create_index("ix_scan_alerts_scan_id_risk", "scan_alerts", ["scan_id", "risk"])

    op.add_column("zap_settings", sa.Column("borrowed", _JSON, nullable=True))


def downgrade() -> None:
    op.drop_column("zap_settings", "borrowed")
    op.drop_table("scan_alerts")
    op.drop_table("scan_resources")
    op.drop_index("uq_scans_on_zap", table_name="scans")
    for name in _CHECKS:
        op.drop_constraint(op.f(f"ck_scans_{name}"), "scans", type_="check")
    # The configuration stays. What the execution found is lost.
    op.execute("UPDATE scans SET status = 'READY' WHERE status NOT IN ('DRAFT', 'READY')")
    for column in _columns():
        op.drop_column("scans", column.name)
    for kind in ("scan_step", "scan_error", "scan_resource_source", "scan_alert_confidence"):
        op.execute(f"DROP TYPE {kind}")
    _replace_status(_BEFORE)
