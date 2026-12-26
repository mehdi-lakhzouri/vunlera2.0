"""What became of each rule of an attack

Revision ID: 0011_scan_attack_rules
Revises: 0010_active_scans
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011_scan_attack_rules"
down_revision: str | None = "0010_active_scans"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("scans", sa.Column("attack_rules", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("scans", "attack_rules")
