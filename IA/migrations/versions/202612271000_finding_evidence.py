"""The requests and the answers behind the findings

An empty table. Nothing can fill it for the scans that already ended: ZAP forgot their
messages.

Revision ID: 0013_finding_evidence
Revises: 0012_findings
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013_finding_evidence"
down_revision: str | None = "0012_findings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "finding_evidence",
        sa.Column("scan_alert_id", sa.Uuid(), nullable=False),
        sa.Column(
            "kind", sa.Enum("OBSERVED", "ORIGINAL", name="finding_exchange_kind"), nullable=False
        ),
        sa.Column("request_head", sa.Text(), nullable=False),
        sa.Column("request_body", sa.Text(), nullable=True),
        sa.Column("status_code", sa.SmallInteger(), nullable=True),
        sa.Column("response_head", sa.Text(), nullable=True),
        sa.Column("response_body", sa.Text(), nullable=True),
        sa.Column("response_length", sa.Integer(), nullable=False),
        sa.Column("truncated", sa.Boolean(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_ms", sa.BigInteger(), nullable=True),
        sa.ForeignKeyConstraint(
            ["scan_alert_id"],
            ["scan_alerts.id"],
            name=op.f("fk_finding_evidence_scan_alert_id_scan_alerts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("scan_alert_id", "kind", name=op.f("pk_finding_evidence")),
    )


def downgrade() -> None:
    op.drop_table("finding_evidence")
    op.execute("DROP TYPE finding_exchange_kind")
