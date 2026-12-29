"""The status of a run. Every change goes through `move`.

PostgreSQL decides: a change only happens from a status that allows it, so a message
delivered twice, a late worker or two users at once cannot undo each other.
"""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, Text, cast, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_harness.enums import RunError, RunStatus
from app.modules.agent_harness.tables import CHECKPOINT_TABLES, AgentRun
from app.modules.memory import service as memory

_MOVES: dict[RunStatus, frozenset[RunStatus]] = {
    # Back to WAITING_FOR_REVIEW: the answer could not be queued.
    RunStatus.QUEUED: frozenset(
        {
            RunStatus.RUNNING,
            RunStatus.WAITING_FOR_REVIEW,
            RunStatus.FAILED,
            RunStatus.CANCELLED,
        }
    ),
    # Again RUNNING: its worker died, and another one goes on from the last checkpoint.
    RunStatus.RUNNING: frozenset(
        {
            RunStatus.RUNNING,
            RunStatus.WAITING_FOR_REVIEW,
            RunStatus.COMPLETED,
            RunStatus.FAILED,
            RunStatus.CANCELLED,
            RunStatus.TIMEOUT,
        }
    ),
    RunStatus.WAITING_FOR_REVIEW: frozenset(
        {RunStatus.QUEUED, RunStatus.CANCELLED, RunStatus.TIMEOUT}
    ),
    # The end.
    RunStatus.COMPLETED: frozenset(),
    RunStatus.FAILED: frozenset(),
    RunStatus.CANCELLED: frozenset(),
    RunStatus.TIMEOUT: frozenset(),
}
FINISHED = frozenset(status for status, moves in _MOVES.items() if not moves)

# A run that nobody answers must not keep its checkpoints for ever.
REVIEW_FOR = timedelta(days=7)
# Workers that may take the same run, one after the other.
MAX_ATTEMPTS = 3


class RunStoppedError(Exception):
    """Somebody cancelled the run, or erased it."""


def utc_now() -> datetime:
    return datetime.now(UTC)


def sources(status: RunStatus) -> frozenset[RunStatus]:
    return frozenset(source for source, moves in _MOVES.items() if status in moves)


async def forget(session: AsyncSession, threads: Sequence[UUID]) -> None:
    """A run that ended never starts again: its checkpoints have no use any more."""
    names = [str(thread) for thread in threads]
    for table in CHECKPOINT_TABLES:
        await session.execute(delete(table).where(table.c.thread_id.in_(names)))


async def forget_orphans(session: AsyncSession) -> None:
    """What a worker wrote between the end of its run and its own death."""
    alive = select(cast(AgentRun.thread_id, Text)).where(AgentRun.status.not_in(FINISHED))
    for table in CHECKPOINT_TABLES:
        await session.execute(delete(table).where(table.c.thread_id.not_in(alive)))


async def erase(session: AsyncSession, project_id: UUID) -> int:
    """The runs of a project, whatever their status, and their checkpoints.

    A worker that is busy with one stops before the next step, as after a cancellation. What the
    runs spent stays in `ai_usage_logs`. What they left in the memory goes too.
    """
    # In the order of `memory/service.py`: the findings may be erased at the same moment.
    await session.execute(
        select(AgentRun.id)
        .where(AgentRun.project_id == project_id)
        .order_by(AgentRun.id)
        .with_for_update()
    )
    await memory.erase(session, project_id)
    erased = await session.scalars(
        delete(AgentRun).where(AgentRun.project_id == project_id).returning(AgentRun.id)
    )
    count = len(erased.all())
    await forget_orphans(session)
    return count


async def move(
    session: AsyncSession, status: RunStatus, *where: ColumnElement[bool], **values: Any
) -> list[AgentRun]:
    """The runs that changed. The others were not in a status that allows it."""
    if status in FINISHED:
        values = {"review": None, "answer": None, "finished_at": utc_now()} | values
    moved = await session.scalars(
        update(AgentRun)
        .where(AgentRun.status.in_(sources(status)), *where)
        .values(status=status, **values)
        .returning(AgentRun)
        .execution_options(synchronize_session=False, populate_existing=True)
    )
    runs = list(moved)
    if runs and status in FINISHED:
        await forget(session, [run.thread_id for run in runs])
    return runs


async def claim(session: AsyncSession, run_id: UUID) -> AgentRun | None:
    """For the worker that holds the lock of the run, so a RUNNING one was abandoned."""
    this = AgentRun.id == run_id
    exhausted = AgentRun.attempts >= MAX_ATTEMPTS
    if await move(session, RunStatus.FAILED, this, exhausted, error_code=RunError.WORKER_LOST):
        return None
    runs = await move(
        session,
        RunStatus.RUNNING,
        this,
        attempts=AgentRun.attempts + 1,
        started_at=func.coalesce(AgentRun.started_at, func.now()),
    )
    return runs[0] if runs else None


async def require_running(session: AsyncSession, run: AgentRun) -> None:
    """For a worker, before it goes on."""
    status = await session.scalar(select(AgentRun.status).where(AgentRun.id == run.id))
    if status is not RunStatus.RUNNING:
        raise RunStoppedError


async def recover(session: AsyncSession) -> list[UUID]:
    """The runs to deliver again. One that is alive, or already queued, ignores it."""
    waiting = AgentRun.status == RunStatus.WAITING_FOR_REVIEW
    await move(session, RunStatus.TIMEOUT, waiting, AgentRun.updated_at < utc_now() - REVIEW_FOR)
    await forget_orphans(session)
    await memory.forget_expired(session)
    unfinished = AgentRun.status.in_((RunStatus.QUEUED, RunStatus.RUNNING))
    return list(await session.scalars(select(AgentRun.id).where(unfinished)))
