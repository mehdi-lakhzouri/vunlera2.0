"""The number that ZAP gave to an alert: what is stored twice stays there once

Revision ID: 0030_zap_alert_ids
Revises: 0029_api_imports
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0030_zap_alert_ids"
down_revision: str | None = "0029_api_imports"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The alerts of before, and those of a report, have none.
    op.add_column("scan_alerts", sa.Column("zap_alert_id", sa.Integer(), nullable=True))
    op.create_unique_constraint(
        op.f("uq_scan_alerts_scan_id"), "scan_alerts", ["scan_id", "zap_alert_id"]
    )


def downgrade() -> None:
    op.drop_constraint(op.f("uq_scan_alerts_scan_id"), "scan_alerts", type_="unique")
    op.drop_column("scan_alerts", "zap_alert_id")
