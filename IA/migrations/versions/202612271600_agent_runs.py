"""Runs of the agent workflows, and what each one spent

An empty table, and an empty column of `ai_usage_logs`: the calls made so far belong to no run.

Revision ID: 0015_agent_runs
Revises: 0014_evidence_sha256
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015_agent_runs"
down_revision: str | None = "0014_evidence_sha256"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_ENDED = "status IN ('COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT')"


def upgrade() -> None:
    now = sa.text("now()")
    op.create_table(
        "agent_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workflow", sa.String(length=60), nullable=False),
        sa.Column("workflow_version", sa.SmallInteger(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("requested_by", sa.Uuid(), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "QUEUED",
                "RUNNING",
                "WAITING_FOR_REVIEW",
                "COMPLETED",
                "FAILED",
                "CANCELLED",
                "TIMEOUT",
                name="agent_run_status",
            ),
            server_default="QUEUED",
            nullable=False,
        ),
        sa.Column(
            "thread_id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("parameters", postgresql.JSONB(), nullable=False),
        sa.Column("review", postgresql.JSONB(none_as_null=True), nullable=True),
        sa.Column("answer", postgresql.JSONB(none_as_null=True), nullable=True),
        sa.Column("result", postgresql.JSONB(none_as_null=True), nullable=True),
        sa.Column("error_code", sa.String(length=60), nullable=True),
        sa.Column("attempts", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.CheckConstraint(
            f"(finished_at IS NOT NULL) = ({_ENDED})", name=op.f("ck_agent_runs_finished")
        ),
        sa.CheckConstraint(
            "(error_code IS NOT NULL) = (status = 'FAILED')", name=op.f("ck_agent_runs_error")
        ),
        sa.CheckConstraint(
            "(result IS NOT NULL) = (status = 'COMPLETED')", name=op.f("ck_agent_runs_result")
        ),
        sa.CheckConstraint(
            "review IS NOT NULL OR status <> 'WAITING_FOR_REVIEW'",
            name=op.f("ck_agent_runs_review"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_runs")),
        sa.UniqueConstraint("thread_id", name=op.f("uq_agent_runs_thread_id")),
    )
    op.add_column("ai_usage_logs", sa.Column("agent_run_id", sa.Uuid(), nullable=True))
    op.create_index(
        "ix_ai_usage_logs_agent_run_id",
        "ai_usage_logs",
        ["agent_run_id"],
        postgresql_where=sa.text("agent_run_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_ai_usage_logs_agent_run_id", table_name="ai_usage_logs")
    op.drop_column("ai_usage_logs", "agent_run_id")
    op.drop_table("agent_runs")
    op.execute("DROP TYPE agent_run_status")
