"""What the tests of a profile say about it. Deduced each time, never stored."""

from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import ColumnElement, and_, or_, select, update
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.enums import (
    AuthProfileStatus,
    AuthTestReason,
    AuthTestStatus,
)
from app.modules.auth_profiles.readiness import fingerprint
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS
from app.modules.auth_profiles.tables import AuthProfile, AuthProfileTest

_FRESH = timedelta(days=30)
ACTIVE_TESTS = (AuthTestStatus.QUEUED, AuthTestStatus.RUNNING)


def _lost(now: datetime) -> ColumnElement[bool]:
    """No worker took it, or the one that did disappeared."""
    return or_(
        and_(
            AuthProfileTest.status == AuthTestStatus.QUEUED,
            AuthProfileTest.authorized_until < now - timedelta(seconds=30),
        ),
        and_(
            AuthProfileTest.status == AuthTestStatus.RUNNING,
            AuthProfileTest.started_at < now - timedelta(seconds=LOST_AFTER_SECONDS),
        ),
    )


async def close_lost_tests(session: AsyncSession, profile_ids: Iterable[UUID]) -> None:
    now = datetime.now(UTC)
    await session.execute(
        update(AuthProfileTest)
        .where(AuthProfileTest.profile_id.in_(profile_ids), _lost(now))
        .values(
            status=AuthTestStatus.TIMED_OUT,
            reason=AuthTestReason.WORKER_LOST,
            step=None,
            finished_at=now,
        )
        .execution_options(synchronize_session=False)
    )


async def latest(
    session: AsyncSession, ids: list[UUID], *where: ColumnElement[bool]
) -> dict[UUID, AuthProfileTest]:
    tests = await session.scalars(
        select(AuthProfileTest)
        .where(AuthProfileTest.profile_id.in_(ids), *where)
        .ext(distinct_on(AuthProfileTest.profile_id))
        .order_by(AuthProfileTest.profile_id, AuthProfileTest.created_at.desc())
        .execution_options(populate_existing=True)
    )
    return {test.profile_id: test for test in tests}


def judge(
    profile: AuthProfile,
    last: AuthProfileTest | None,
    judged: AuthProfileTest | None,
    current: tuple[int, str | None],
) -> AuthProfileStatus:
    if not profile.enabled or profile.archived_at or profile.deleted_at:
        return AuthProfileStatus.DISABLED
    if last and last.status in ACTIVE_TESTS:
        return AuthProfileStatus.TESTING
    if judged is None or judged.verdict is None or judged.finished_at is None:
        return AuthProfileStatus.NOT_TESTED
    tested = (judged.profile_revision, judged.scope_revision, judged.zap_fingerprint)
    if tested != (profile.revision, *current) or judged.finished_at < datetime.now(UTC) - _FRESH:
        return AuthProfileStatus.STALE
    return AuthProfileStatus(judged.verdict)


async def status_of(
    session: AsyncSession, profile: AuthProfile, scope_revision: int
) -> AuthProfileStatus:
    """Of one profile, for the scope of its target as it is now."""
    ids = [profile.id]
    await close_lost_tests(session, ids)
    last = await latest(session, ids)
    judged = await latest(session, ids, AuthProfileTest.verdict.is_not(None))
    current = (scope_revision, fingerprint(await session.get(ZapSettings, 1)))
    return judge(profile, last.get(profile.id), judged.get(profile.id), current)
