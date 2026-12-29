from collections.abc import Sequence
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    Enum,
    Index,
    Integer,
    LargeBinary,
    PrimaryKeyConstraint,
    SmallInteger,
    String,
    Table,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.agent_harness.enums import RunStatus

_TIMESTAMP = DateTime(timezone=True)
_ENDED = "status IN ('COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT')"


class AgentRun(Base):
    """One execution of a workflow. Its tokens and its cost are in `ai_usage_logs`.

    Users and projects belong to backend-next, so there is no foreign key.
    """

    __tablename__ = "agent_runs"
    __table_args__ = (
        CheckConstraint(f"(finished_at IS NOT NULL) = ({_ENDED})", "finished"),
        CheckConstraint("(error_code IS NOT NULL) = (status = 'FAILED')", "error"),
        CheckConstraint("(result IS NOT NULL) = (status = 'COMPLETED')", "result"),
        CheckConstraint("review IS NOT NULL OR status <> 'WAITING_FOR_REVIEW'", "review"),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012

    # Chosen by backend-next, which audits it first.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    workflow: Mapped[str] = mapped_column(String(60))
    workflow_version: Mapped[int] = mapped_column(SmallInteger)
    # NULL: the run is not about a project.
    project_id: Mapped[UUID | None]
    # NULL: a background job asked for it.
    requested_by: Mapped[UUID | None]
    status: Mapped[RunStatus] = mapped_column(
        Enum(RunStatus, name="agent_run_status"), server_default=RunStatus.QUEUED
    )
    # Of its checkpoints.
    thread_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    # What to work on: references, never the content itself.
    parameters: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # The question to a person, then the answer until the workflow has read it.
    review: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    answer: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # Who gave the last answer. It stays after the end.
    answered_by: Mapped[UUID | None]
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    error_code: Mapped[str | None] = mapped_column(String(60))
    # How many workers took it since a person last acted on it.
    attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    started_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    finished_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        _TIMESTAMP, server_default=func.now(), onupdate=func.now()
    )


# The tables of LangGraph. Alembic creates them as `AsyncPostgresSaver.setup()` would, and
# `setup()` itself is never called: the runtime role cannot create a table. A test compares the
# two, and fails when an upgrade of LangGraph changes them.


def _table(name: str, key: Sequence[str], *columns: Column[object]) -> Table:
    return Table(
        name,
        Base.metadata,
        Column("thread_id", Text, nullable=False),
        Column("checkpoint_ns", Text, nullable=False, server_default=text("''")),
        *columns,
        PrimaryKeyConstraint("thread_id", "checkpoint_ns", *key, name=f"{name}_pkey"),
        Index(f"{name}_thread_id_idx", "thread_id"),
    )


Table(
    "checkpoint_migrations",
    Base.metadata,
    Column("v", Integer, autoincrement=False),
    PrimaryKeyConstraint("v", name="checkpoint_migrations_pkey"),
)
CHECKPOINT_TABLES = (
    _table(
        "checkpoints",
        ["checkpoint_id"],
        Column("checkpoint_id", Text, nullable=False),
        Column("parent_checkpoint_id", Text),
        Column("type", Text),
        Column("checkpoint", JSONB, nullable=False),
        Column("metadata", JSONB, nullable=False, server_default=text("'{}'")),
    ),
    _table(
        "checkpoint_blobs",
        ["channel", "version"],
        Column("channel", Text, nullable=False),
        Column("version", Text, nullable=False),
        Column("type", Text, nullable=False),
        Column("blob", LargeBinary),
    ),
    _table(
        "checkpoint_writes",
        ["checkpoint_id", "task_id", "idx"],
        Column("checkpoint_id", Text, nullable=False),
        Column("task_id", Text, nullable=False),
        Column("idx", Integer, nullable=False),
        Column("channel", Text, nullable=False),
        Column("type", Text),
        Column("blob", LargeBinary, nullable=False),
        Column("task_path", Text, nullable=False, server_default=text("''")),
    ),
)
