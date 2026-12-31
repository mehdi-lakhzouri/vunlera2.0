"""What the Validation Agent proposes for a finding, and what a person decides

One empty table, and the decisions that a finding may have. No row is changed.

Revision ID: 0022_finding_analyses
Revises: 0021_agent_traces
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0022_finding_analyses"
down_revision: str | None = "0021_agent_traces"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_VERDICT: sa.Enum = postgresql.ENUM(
    "TRUE_POSITIVE",
    "FALSE_POSITIVE",
    "INCONCLUSIVE",
    name="finding_verdict",
    create_type=False,
)


_DECISIONS = ("TRUE_POSITIVE", "FALSE_POSITIVE", "INCONCLUSIVE")


def upgrade() -> None:
    for decision in _DECISIONS:
        op.execute(f"ALTER TYPE finding_review_state ADD VALUE '{decision}'")
    _VERDICT.create(op.get_bind())
    op.create_table(
        "finding_analyses",
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("finding_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=True),
        sa.Column("proposed_verdict", _VERDICT, nullable=False),
        sa.Column("termination", sa.String(length=40), nullable=False),
        sa.Column("proposal", postgresql.JSONB(), nullable=False),
        sa.Column("versions", postgresql.JSONB(), nullable=False),
        sa.Column("reviewed_verdict", _VERDICT, nullable=True),
        sa.Column("review_comment", sa.String(length=400), nullable=True),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "num_nonnulls(reviewed_verdict, reviewed_by, reviewed_at) IN (0, 3)",
            name=op.f("ck_finding_analyses_reviewed"),
        ),
        sa.CheckConstraint(
            "review_comment IS NULL OR reviewed_verdict IS NOT NULL",
            name=op.f("ck_finding_analyses_comment"),
        ),
        sa.ForeignKeyConstraint(
            ["finding_id"],
            ["findings.id"],
            name=op.f("fk_finding_analyses_finding_id_findings"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["agent_runs.id"],
            name=op.f("fk_finding_analyses_run_id_agent_runs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("run_id", name=op.f("pk_finding_analyses")),
    )
    op.create_index(
        "ix_finding_analyses_finding_id_created_at",
        "finding_analyses",
        ["finding_id", "created_at"],
    )


def downgrade() -> None:
    """What people decided is lost: PostgreSQL cannot take a value out of a type."""
    op.drop_table("finding_analyses")
    op.execute("DROP TYPE finding_verdict")
    op.execute("ALTER TABLE findings ALTER COLUMN review_state DROP DEFAULT")
    op.execute("ALTER TYPE finding_review_state RENAME TO finding_review_state_old")
    op.execute("CREATE TYPE finding_review_state AS ENUM ('UNREVIEWED')")
    op.execute(
        "ALTER TABLE findings ALTER COLUMN review_state TYPE finding_review_state"
        " USING 'UNREVIEWED'::finding_review_state"
    )
    op.execute("ALTER TABLE findings ALTER COLUMN review_state SET DEFAULT 'UNREVIEWED'")
    op.execute("DROP TYPE finding_review_state_old")
