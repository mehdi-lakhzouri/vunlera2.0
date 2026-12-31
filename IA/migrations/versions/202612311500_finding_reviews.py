"""What a person decides about a finding without any proposal of the agent

One empty table. No row is changed.

Revision ID: 0023_finding_reviews
Revises: 0022_finding_analyses
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0023_finding_reviews"
down_revision: str | None = "0022_finding_analyses"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_VERDICT: sa.Enum = postgresql.ENUM(name="finding_verdict", create_type=False)


def upgrade() -> None:
    op.create_table(
        "finding_reviews",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("finding_id", sa.Uuid(), nullable=False),
        sa.Column("verdict", _VERDICT, nullable=False),
        sa.Column("comment", sa.String(length=400), nullable=True),
        sa.Column("reviewed_by", sa.Uuid(), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["finding_id"],
            ["findings.id"],
            name=op.f("fk_finding_reviews_finding_id_findings"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_finding_reviews")),
    )
    op.create_index("ix_finding_reviews_finding_id", "finding_reviews", ["finding_id"])


def downgrade() -> None:
    """The decisions are lost, and stay in the state of the findings."""
    op.drop_table("finding_reviews")
