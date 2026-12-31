"""The analyses that a scan starts by itself, once it has ended

Revision ID: 0027_auto_analysis
Revises: 0026_ajax_spider
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0027_auto_analysis"
down_revision: str | None = "0026_ajax_spider"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # NULL: none, as before.
    op.add_column("scans", sa.Column("auto_analysis", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("scans", "auto_analysis")
