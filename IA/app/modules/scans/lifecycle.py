"""The status of a scan. Every change after the validation goes through `move`.

PostgreSQL decides: a change only happens from a status that allows it, so a message
delivered twice, a late worker or two users at once cannot undo each other.
"""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.scans.enums import ScanError, ScanStatus
from app.modules.scans.tables import Scan

_MOVES: dict[ScanStatus, frozenset[ScanStatus]] = {
    ScanStatus.DRAFT: frozenset({ScanStatus.READY}),
    ScanStatus.READY: frozenset({ScanStatus.QUEUED}),
    # Back to READY: it could not even be queued.
    ScanStatus.QUEUED: frozenset(
        {ScanStatus.RUNNING, ScanStatus.CANCELLED, ScanStatus.FAILED, ScanStatus.READY}
    ),
    ScanStatus.RUNNING: frozenset(
        {
            ScanStatus.CANCEL_REQUESTED,
            ScanStatus.COMPLETED,
            ScanStatus.FAILED,
            ScanStatus.TIMEOUT,
        }
    ),
    ScanStatus.CANCEL_REQUESTED: frozenset({ScanStatus.CANCELLED, ScanStatus.FAILED}),
    # The end. A scan runs once.
    ScanStatus.COMPLETED: frozenset(),
    ScanStatus.FAILED: frozenset(),
    ScanStatus.CANCELLED: frozenset(),
    ScanStatus.TIMEOUT: frozenset(),
}
ACTIVE = frozenset({ScanStatus.QUEUED, ScanStatus.RUNNING, ScanStatus.CANCEL_REQUESTED})
FINISHED = frozenset(status for status, moves in _MOVES.items() if not moves)

# Longer than the wait for ZAP.
_QUEUED_FOR = timedelta(minutes=10)
# Longer than anything a worker does between two signs of life.
SILENT_SECONDS = 180


def utc_now() -> datetime:
    return datetime.now(UTC)


def sources(status: ScanStatus) -> frozenset[ScanStatus]:
    return frozenset(source for source, moves in _MOVES.items() if status in moves)


async def move(
    session: AsyncSession, status: ScanStatus, *where: ColumnElement[bool], **values: Any
) -> list[UUID]:
    """The scans that changed. The others were not in a status that allows it."""
    if status in FINISHED:
        values = {"step": None, "progress": None, "finished_at": utc_now()} | values
    moved = await session.scalars(
        update(Scan)
        .where(Scan.status.in_(sources(status)), *where)
        .values(status=status, **values)
        .returning(Scan.id)
        .execution_options(synchronize_session=False)
    )
    return list(moved)


async def cancel(session: AsyncSession, which: ColumnElement[bool]) -> int:
    """At once when nothing started. Otherwise the worker stops ZAP first."""
    now = utc_now()
    waiting = await move(
        session,
        ScanStatus.CANCELLED,
        which,
        Scan.status == ScanStatus.QUEUED,
        cancel_requested_at=now,
    )
    running = await move(session, ScanStatus.CANCEL_REQUESTED, which, cancel_requested_at=now)
    return len(waiting) + len(running)


async def close_lost(session: AsyncSession) -> None:
    """No worker took them, or the one that did disappeared. They never start again."""
    now = utc_now()
    lost = or_(
        and_(Scan.status == ScanStatus.QUEUED, Scan.queued_at < now - _QUEUED_FOR),
        and_(
            Scan.status.in_((ScanStatus.RUNNING, ScanStatus.CANCEL_REQUESTED)),
            Scan.heartbeat_at < now - timedelta(seconds=SILENT_SECONDS),
        ),
    )
    await move(session, ScanStatus.FAILED, lost, error=ScanError.WORKER_LOST)


async def zap_is_taken(session: AsyncSession) -> bool:
    await close_lost(session)
    taken = await session.scalar(
        select(func.count()).select_from(Scan).where(Scan.status.in_(ACTIVE))
    )
    return bool(taken)
