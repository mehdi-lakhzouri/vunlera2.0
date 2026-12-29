"""What the agent runs leave to the next ones, and who answered each run

An empty table, and an empty column of `agent_runs`: nobody knows who answered so far.

Revision ID: 0019_agent_memories
Revises: 0018_ollama
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0019_agent_memories"
down_revision: str | None = "0018_ollama"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("agent_runs", sa.Column("answered_by", sa.Uuid(), nullable=True))
    op.create_table(
        "agent_memories",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("finding_id", sa.Uuid(), nullable=True),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "OBSERVATION", "PROPOSAL", "VALIDATED", "CORRECTED", name="agent_memory_status"
            ),
            nullable=False,
        ),
        sa.Column("summary", sa.String(length=500), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("alert_ids", postgresql.ARRAY(sa.Uuid()), nullable=False),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "(status IN ('VALIDATED', 'CORRECTED')) = (reviewed_by IS NOT NULL)",
            name=op.f("ck_agent_memories_reviewed"),
        ),
        sa.CheckConstraint(
            "finding_id IS NOT NULL OR alert_ids = '{}'", name=op.f("ck_agent_memories_evidence")
        ),
        sa.CheckConstraint("expires_at > created_at", name=op.f("ck_agent_memories_expires")),
        sa.ForeignKeyConstraint(
            ["finding_id"],
            ["findings.id"],
            name=op.f("fk_agent_memories_finding_id_findings"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["agent_runs.id"],
            name=op.f("fk_agent_memories_run_id_agent_runs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_memories")),
        sa.UniqueConstraint(
            "project_id",
            "finding_id",
            "sha256",
            name=op.f("uq_agent_memories_project_id"),
            postgresql_nulls_not_distinct=True,
        ),
    )
    op.create_index(op.f("ix_agent_memories_finding_id"), "agent_memories", ["finding_id"])
    op.create_index(op.f("ix_agent_memories_run_id"), "agent_memories", ["run_id"])


def downgrade() -> None:
    op.drop_table("agent_memories")
    op.execute("DROP TYPE agent_memory_status")
    op.drop_column("agent_runs", "answered_by")
