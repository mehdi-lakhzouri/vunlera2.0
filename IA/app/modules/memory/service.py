"""What enters the memory, and what leaves it. `retrieval.py` reads it.

Several transactions may meet on the same rows. All of them lock the runs first, then the
findings, then the memories, each in one order, so that none waits for another for ever.
"""

import hashlib
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.redaction import redact_content
from app.modules.agent_harness.tables import AgentRun
from app.modules.findings.tables import Finding, FindingOccurrence
from app.modules.memory.schemas import MAX_SUMMARY, NewMemory
from app.modules.memory.tables import AgentMemory

logger = get_logger(__name__)

# From the day it is written. Reading it, or saying it again, does not make it last longer.
KEPT = timedelta(days=90)
KEPT_WHEN_REVIEWED = timedelta(days=365)


def fingerprint(summary: str) -> str:
    return hashlib.sha256(" ".join(summary.casefold().split()).encode()).hexdigest()


async def keep(session: AsyncSession, run: AgentRun, memories: Sequence[NewMemory]) -> int:
    """In the transaction that completes the run, whose row is already locked.

    What cannot be traced to the run, to a finding of its project or to a person is left out: it
    is logged, and the run is a success all the same.
    """
    if not memories:
        return 0
    await forget_expired(session)
    traced = await _findings(session, run, memories)
    refused: list[str] = []
    accepted: list[tuple[str, str, NewMemory, str]] = []
    for memory in memories:
        if problem := await _problem(session, run, memory, traced):
            refused.append(problem)
            continue
        # A masked secret may be longer than it was.
        summary = redact_content(memory.summary)[:MAX_SUMMARY]
        accepted.append((str(memory.finding_id), fingerprint(summary), memory, summary))
    kept = 0
    for _, sha256, memory, summary in sorted(accepted, key=lambda item: item[:2]):
        kept += await _write(session, run, memory, summary, sha256)
    logger.info(
        "Memories kept",
        event_type="agent.memories_kept",
        kept=kept,
        # A statement that was already there.
        known=len(accepted) - kept,
        refused=refused,
    )
    return kept


async def _findings(
    session: AsyncSession, run: AgentRun, memories: Sequence[NewMemory]
) -> frozenset[UUID]:
    """Those of the project, which cannot disappear before the end of the transaction."""
    named = {memory.finding_id for memory in memories if memory.finding_id}
    found = await session.scalars(
        select(Finding.id)
        .where(Finding.id.in_(named), Finding.project_id == run.project_id)
        .order_by(Finding.id)
        .with_for_update(read=True, key_share=True)
    )
    return frozenset(found)


async def _problem(
    session: AsyncSession, run: AgentRun, memory: NewMemory, findings: frozenset[UUID]
) -> str | None:
    if run.project_id is None:
        return "NO_PROJECT"
    if memory.status.is_human and run.answered_by is None:
        return "NO_REVIEWER"
    if memory.finding_id is None:
        return None
    if memory.finding_id not in findings:
        return "UNKNOWN_FINDING"
    known = await session.scalar(
        select(func.count()).where(
            FindingOccurrence.finding_id == memory.finding_id,
            FindingOccurrence.scan_alert_id.in_(memory.alert_ids),
        )
    )
    return None if known == len(memory.alert_ids) else "UNKNOWN_EVIDENCE"


async def _write(
    session: AsyncSession, run: AgentRun, memory: NewMemory, summary: str, sha256: str
) -> int:
    now, human = datetime.now(UTC), memory.status.is_human
    values = {
        "run_id": run.id,
        "status": memory.status,
        "summary": summary,
        "alert_ids": sorted(memory.alert_ids),
        "reviewed_by": run.answered_by if human else None,
        "created_at": now,
        "expires_at": now + (KEPT_WHEN_REVIEWED if human else KEPT),
    }
    row = insert(AgentMemory).values(
        project_id=run.project_id, finding_id=memory.finding_id, sha256=sha256, **values
    )
    # Only a person replaces what is known. A model that reads its own proposal and says it again
    # makes it neither truer nor more recent.
    written = await session.scalars(
        row.on_conflict_do_update(
            constraint="uq_agent_memories_project_id",
            set_=values,
            where=row.excluded.reviewed_by.is_not(None),
        ).returning(AgentMemory.id)
    )
    return len(written.all())


async def forget_expired(session: AsyncSession) -> None:
    """They are not read any more since they expired."""
    expired = (
        select(AgentMemory.id)
        .where(AgentMemory.expires_at <= func.now())
        .with_for_update(skip_locked=True)
    )
    await session.execute(delete(AgentMemory).where(AgentMemory.id.in_(expired)))


async def erase(session: AsyncSession, project_id: UUID, *where: ColumnElement[bool]) -> int:
    """Some of the memories of a project, or all of them."""
    which = (AgentMemory.project_id == project_id, *where)
    locked = await session.scalars(
        select(AgentMemory.id).where(*which).order_by(AgentMemory.id).with_for_update()
    )
    count = len(locked.all())
    await session.execute(delete(AgentMemory).where(*which))
    return count
