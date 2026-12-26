"""Findings, and the alerts behind each of them

Two empty tables. The alerts that are already stored are attached by a command, not here:
see app/modules/findings/backfill.py.

Revision ID: 0012_findings
Revises: 0011_scan_attack_rules
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0012_findings"
down_revision: str | None = "0011_scan_attack_rules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)
_NOW = sa.text("now()")
# Those of the alerts.
_SEVERITY: sa.types.TypeEngine[str] = postgresql.ENUM(
    "HIGH", "MEDIUM", "LOW", "INFORMATIONAL", name="zap_risk", create_type=False
)
_CONFIDENCE: sa.types.TypeEngine[str] = postgresql.ENUM(
    "FALSE_POSITIVE",
    "LOW",
    "MEDIUM",
    "HIGH",
    "CONFIRMED",
    name="scan_alert_confidence",
    create_type=False,
)


def upgrade() -> None:
    op.create_table(
        "findings",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("source", sa.Enum("ZAP", name="finding_source"), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("plugin_id", sa.Integer(), nullable=False),
        sa.Column("alert_ref", sa.String(length=40), nullable=False),
        sa.Column("url", sa.String(length=600), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=True),
        sa.Column("param", sa.String(length=300), nullable=True),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("severity", _SEVERITY, nullable=False),
        sa.Column("confidence", _CONFIDENCE, nullable=False),
        sa.Column("cwe_id", sa.Integer(), nullable=True),
        sa.Column("wasc_id", sa.Integer(), nullable=True),
        sa.Column("first_seen_at", _TIMESTAMP, nullable=False),
        sa.Column("last_seen_at", _TIMESTAMP, nullable=False),
        sa.Column(
            "review_state",
            sa.Enum("UNREVIEWED", name="finding_review_state"),
            server_default="UNREVIEWED",
            nullable=False,
        ),
        sa.Column("created_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.Column("updated_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.CheckConstraint("first_seen_at <= last_seen_at", name=op.f("ck_findings_seen")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_findings")),
        sa.UniqueConstraint("target_id", "fingerprint", name=op.f("uq_findings_target_id")),
    )
    op.create_index(op.f("ix_findings_project_id"), "findings", ["project_id"])
    op.create_table(
        "finding_occurrences",
        sa.Column("scan_alert_id", sa.Uuid(), nullable=False),
        sa.Column("finding_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["finding_id"],
            ["findings.id"],
            name=op.f("fk_finding_occurrences_finding_id_findings"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["scan_alert_id"],
            ["scan_alerts.id"],
            name=op.f("fk_finding_occurrences_scan_alert_id_scan_alerts"),
        ),
        sa.PrimaryKeyConstraint("scan_alert_id", name=op.f("pk_finding_occurrences")),
    )
    op.create_index(
        op.f("ix_finding_occurrences_finding_id"), "finding_occurrences", ["finding_id"]
    )


def downgrade() -> None:
    # The alerts stay: the command can attach them again.
    op.drop_table("finding_occurrences")
    op.drop_table("findings")
    for kind in ("finding_source", "finding_review_state"):
        op.execute(f"DROP TYPE {kind}")
