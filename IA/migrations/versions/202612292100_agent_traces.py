"""What happens in each execution of an agent run

Two empty tables, and an empty column of `ai_usage_logs`: nothing was recorded so far.

Revision ID: 0021_agent_traces
Revises: 0020_knowledge
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0021_agent_traces"
down_revision: str | None = "0020_knowledge"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STATUS: sa.Enum = postgresql.ENUM(
    "RUNNING",
    "SUCCEEDED",
    "INTERRUPTED",
    "FAILED",
    "CANCELLED",
    name="agent_trace_status",
    create_type=False,
)


def upgrade() -> None:
    _STATUS.create(op.get_bind())
    op.create_table(
        "agent_traces",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("attempt", sa.SmallInteger(), nullable=False),
        sa.Column("correlation_id", sa.String(length=64), nullable=False),
        sa.Column("status", _STATUS, nullable=False),
        sa.Column("error_code", sa.String(length=60), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dropped_spans", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "export_status",
            sa.Enum("PENDING", "SENT", "FAILED", name="agent_export_status"),
            nullable=True,
        ),
        sa.Column(
            "export_attempts", sa.SmallInteger(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column(
            "export_error",
            sa.Enum(
                "UNREACHABLE",
                "TIMEOUT",
                "RATE_LIMITED",
                "UNAVAILABLE",
                "KEY_REFUSED",
                "REJECTED",
                "ABANDONED",
                name="agent_export_error",
            ),
            nullable=True,
        ),
        sa.Column("exported_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("export_url", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "(ended_at IS NULL) = (status = 'RUNNING')", name=op.f("ck_agent_traces_ended")
        ),
        sa.CheckConstraint(
            "(error_code IS NOT NULL) = (status = 'FAILED')", name=op.f("ck_agent_traces_error")
        ),
        sa.CheckConstraint(
            "(exported_at IS NOT NULL) = (export_status = 'SENT')",
            name=op.f("ck_agent_traces_exported"),
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["agent_runs.id"],
            name=op.f("fk_agent_traces_run_id_agent_runs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_traces")),
    )
    op.create_index(op.f("ix_agent_traces_run_id"), "agent_traces", ["run_id"])
    op.create_index(op.f("ix_agent_traces_started_at"), "agent_traces", ["started_at"])
    op.create_index(
        "ix_agent_traces_pending",
        "agent_traces",
        ["started_at"],
        postgresql_where=sa.text("export_status = 'PENDING'"),
    )
    op.create_table(
        "agent_spans",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("trace_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column(
            "kind",
            sa.Enum(
                "STEP",
                "SKILL",
                "TOOL",
                "DOCUMENT",
                "CONTEXT",
                "MODEL",
                "REVIEW",
                name="agent_span_kind",
            ),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("status", _STATUS, nullable=False),
        sa.Column("error_code", sa.String(length=60), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("details", postgresql.JSONB(), nullable=False),
        sa.Column("truncated", sa.Boolean(), nullable=False),
        sa.CheckConstraint("status <> 'RUNNING'", name=op.f("ck_agent_spans_ended")),
        sa.CheckConstraint(
            "(error_code IS NOT NULL) = (status = 'FAILED')", name=op.f("ck_agent_spans_error")
        ),
        sa.CheckConstraint("octet_length(details::text) <= 2048", name=op.f("ck_agent_spans_size")),
        sa.ForeignKeyConstraint(
            ["trace_id"],
            ["agent_traces.id"],
            name=op.f("fk_agent_spans_trace_id_agent_traces"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_agent_spans")),
    )
    op.create_index(op.f("ix_agent_spans_trace_id"), "agent_spans", ["trace_id"])
    op.add_column("ai_usage_logs", sa.Column("agent_span_id", sa.Uuid(), nullable=True))
    op.create_index(
        "ix_ai_usage_logs_agent_span_id",
        "ai_usage_logs",
        ["agent_span_id"],
        postgresql_where=sa.text("agent_span_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_ai_usage_logs_agent_span_id", table_name="ai_usage_logs")
    op.drop_column("ai_usage_logs", "agent_span_id")
    op.drop_table("agent_spans")
    op.drop_table("agent_traces")
    for name in (
        "agent_span_kind",
        "agent_export_error",
        "agent_export_status",
        "agent_trace_status",
    ):
        op.execute(f"DROP TYPE {name}")
