"""The hash of each exchange

The table is still empty: it was created by the previous revision, and only a new scan
fills it.

Revision ID: 0014_evidence_sha256
Revises: 0013_finding_evidence
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_evidence_sha256"
down_revision: str | None = "0013_finding_evidence"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("finding_evidence", sa.Column("sha256", sa.String(length=64), nullable=False))


def downgrade() -> None:
    op.drop_column("finding_evidence", "sha256")
