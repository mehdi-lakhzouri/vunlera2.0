from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.schemas import MAX_SUMMARY

_TIMESTAMP = DateTime(timezone=True)


class AgentMemory(Base):
    """What a run leaves to the next ones: one short statement, and where it comes from.

    The rest is read where it already is: the workflow, its version, its skill and its models
    through the run, the evidence through the alerts.
    """

    __tablename__ = "agent_memories"
    __table_args__ = (
        # A statement is kept once. NULL is a value here: the project as a whole.
        UniqueConstraint("project_id", "finding_id", "sha256", postgresql_nulls_not_distinct=True),
        CheckConstraint(
            "(status IN ('VALIDATED', 'CORRECTED')) = (reviewed_by IS NOT NULL)", "reviewed"
        ),
        CheckConstraint("finding_id IS NOT NULL OR alert_ids = '{}'", "evidence"),
        CheckConstraint("expires_at > created_at", "expires"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    # Of the run. It belongs to backend-next.
    project_id: Mapped[UUID]
    # NULL: about the project as a whole.
    finding_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("findings.id", ondelete="CASCADE"), index=True
    )
    # The runs only disappear with their project.
    run_id: Mapped[UUID] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[MemoryStatus] = mapped_column(Enum(MemoryStatus, name="agent_memory_status"))
    # Without its secrets.
    summary: Mapped[str] = mapped_column(String(MAX_SUMMARY))
    # Of the summary, whatever its case and its spaces.
    sha256: Mapped[str] = mapped_column(String(64))
    # The alerts of the finding whose evidence it relies on.
    alert_ids: Mapped[list[UUID]] = mapped_column(ARRAY(Uuid()))
    # The person who answered the run.
    reviewed_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    expires_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
