from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.validation.enums import Verdict
from app.modules.validation.schemas import MAX_COMMENT

_TIMESTAMP = DateTime(timezone=True)
_VERDICT = Enum(Verdict, name="finding_verdict")


class FindingAnalysis(Base):
    """What one run of the Validation Agent proposed for a finding, and what a person decided.

    A new run adds a row and changes none. Nothing here changes the finding itself. The status,
    the dates and the version of the workflow are in the run, its tokens in `ai_usage_logs`.
    """

    __tablename__ = "finding_analyses"
    __table_args__ = (
        Index("ix_finding_analyses_finding_id_created_at", "finding_id", "created_at"),
        CheckConstraint(
            "num_nonnulls(reviewed_verdict, reviewed_by, reviewed_at) IN (0, 3)", "reviewed"
        ),
        CheckConstraint("review_comment IS NULL OR reviewed_verdict IS NOT NULL", "comment"),
    )

    run_id: Mapped[UUID] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="CASCADE"), primary_key=True
    )
    # It may be deleted alone, with its target. Its project is its own.
    finding_id: Mapped[UUID] = mapped_column(ForeignKey("findings.id", ondelete="CASCADE"))
    # NULL: the agent does not support it.
    category: Mapped[str | None] = mapped_column(String(40))
    # Of the agent. It never changes.
    proposed_verdict: Mapped[Verdict] = mapped_column(_VERDICT)
    termination: Mapped[str] = mapped_column(String(40))
    # See Proposal: the justification, and the references that it relies on.
    proposal: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # See AgentVersions.
    versions: Mapped[dict[str, Any]] = mapped_column(JSONB)

    # Of the person who answered the run.
    reviewed_verdict: Mapped[Verdict | None] = mapped_column(_VERDICT)
    review_comment: Mapped[str | None] = mapped_column(String(MAX_COMMENT))
    reviewed_by: Mapped[UUID | None]
    reviewed_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())


class FindingReview(Base):
    """What a person decided about a finding without any proposal of the agent.

    A new decision adds a row and changes none: the last one holds, see `findings.review_state`.
    What a person decided about a proposal is beside it, in `finding_analyses`.
    """

    __tablename__ = "finding_reviews"
    __table_args__ = (Index("ix_finding_reviews_finding_id", "finding_id"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    finding_id: Mapped[UUID] = mapped_column(ForeignKey("findings.id", ondelete="CASCADE"))
    verdict: Mapped[Verdict] = mapped_column(_VERDICT)
    comment: Mapped[str | None] = mapped_column(String(MAX_COMMENT))
    reviewed_by: Mapped[UUID]
    reviewed_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
