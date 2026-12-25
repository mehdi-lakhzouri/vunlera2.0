"""Reads and changes the profiles of one target. backend-next has checked the access."""

import json
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import ColumnElement, and_, func, or_, select, update
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.credentials import CredentialCipher, CredentialError
from app.core.database import save
from app.core.exceptions import conflict, invalid, not_found
from app.integrations.zap.address import origin_of
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.enums import (
    AuthMethod,
    AuthProfileState,
    AuthProfileStatus,
    AuthScriptStatus,
    AuthTestReason,
    AuthTestStatus,
    AuthTestVerdict,
)
from app.modules.auth_profiles.readiness import capabilities, check_transfer, fingerprint
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS
from app.modules.auth_profiles.schemas import (
    AuthProfileOut,
    AuthProfilePatch,
    AuthScriptSummary,
    AuthTestOut,
    Credentials,
    StartTestIn,
    Verification,
    addresses,
    configuration_adapter,
)
from app.modules.auth_profiles.tables import AuthProfile, AuthProfileTest
from app.modules.scans.lifecycle import zap_is_taken

# How long a test may wait for a worker and for ZAP.
_AUTHORIZED_SECONDS = 120
# Bounded attempts: an application may lock the account.
MAX_TESTS = 5
_TESTS_WINDOW = timedelta(minutes=15)
_FRESH = timedelta(days=30)

_ACTIVE = (AuthTestStatus.QUEUED, AuthTestStatus.RUNNING)


@dataclass(frozen=True, slots=True)
class Place:
    """The target of every call. A profile of another one does not exist."""

    project_id: UUID
    target_id: UUID
    scope_revision: int
    actor_id: UUID | None

    def owns(self) -> ColumnElement[bool]:
        return and_(
            AuthProfile.project_id == self.project_id, AuthProfile.target_id == self.target_id
        )


def utc_now() -> datetime:
    return datetime.now(UTC)


async def find(
    session: AsyncSession, place: Place, profile_id: UUID, *, deleted: bool = False
) -> AuthProfile:
    profile = await session.scalar(
        select(AuthProfile).where(AuthProfile.id == profile_id, place.owns()).with_for_update()
    )
    if profile is None or (profile.deleted_at is not None) != deleted:
        raise not_found("Authentication profile")
    return profile


async def find_usable(session: AsyncSession, place: Place, profile_id: UUID) -> AuthProfile:
    profile = await find(session, place, profile_id)
    if profile.archived_at:
        raise conflict("The profile is archived. Take it out of the archive first.")
    return profile


def touch(profile: AuthProfile, place: Place) -> None:
    profile.updated_by = place.actor_id
    profile.updated_at = utc_now()


# Changes


def _login_settings(profile: AuthProfile) -> dict[str, object]:
    """What the script of the AI was made for."""
    names = ("method", "loginUrl", "hint")
    return {name: profile.configuration.get(name) for name in names}


def apply(profile: AuthProfile, body: AuthProfilePatch) -> None:
    body.apply_to(profile, skip=frozenset({"configuration", "verification"}))
    before = (profile.configuration, profile.verification)
    if (configuration := body.configuration) is not None:
        previous = _login_settings(profile)
        manual = AuthMethod.MANUAL in {profile.method, configuration.method}
        if manual and profile.method is not configuration.method:
            # Cookies are of no use to the other methods, nor a password to this one.
            profile.credential_ciphertext = profile.credentials_updated_at = None
        profile.method = configuration.method
        profile.configuration = configuration.model_dump(mode="json", by_alias=True)
        if previous != _login_settings(profile):
            profile.forget_script()
    if body.verification is not None:
        profile.verification = body.verification.model_dump(mode="json", by_alias=True)
    if before != (profile.configuration, profile.verification):
        profile.revision += 1


def set_credentials(
    profile: AuthProfile, credentials: Credentials, cipher: CredentialCipher
) -> None:
    credentials.check(profile.method)
    profile.credential_ciphertext = cipher.encrypt(credentials.to_secret())
    profile.credentials_updated_at = utc_now()


# Tests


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
    now = utc_now()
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


async def cancel_tests(session: AsyncSession, which: ColumnElement[bool]) -> int:
    """At once when it waits. Between two steps when it runs."""
    now = utc_now()
    profiles = select(AuthProfile.id).where(which).scalar_subquery()
    active = AuthProfileTest.profile_id.in_(profiles)
    waiting = await session.scalars(
        update(AuthProfileTest)
        .where(active, AuthProfileTest.status == AuthTestStatus.QUEUED)
        .values(status=AuthTestStatus.CANCELLED, cancel_requested_at=now, finished_at=now)
        .returning(AuthProfileTest.id)
        .execution_options(synchronize_session=False)
    )
    running = await session.scalars(
        update(AuthProfileTest)
        .where(
            active,
            AuthProfileTest.status == AuthTestStatus.RUNNING,
            AuthProfileTest.cancel_requested_at.is_(None),
        )
        .values(cancel_requested_at=now)
        .returning(AuthProfileTest.id)
        .execution_options(synchronize_session=False)
    )
    return len(waiting.all()) + len(running.all())


def _check_hint(profile: AuthProfile, cipher: CredentialCipher) -> None:
    """The hint is sent to a model, and shown to everyone who sees the profile."""
    try:
        secret = json.loads(cipher.decrypt(profile.credential_ciphertext or "").get_secret_value())
    except CredentialError:
        raise conflict("The stored credentials cannot be decrypted: enter them again.") from None
    hint = str(profile.configuration.get("hint") or "").lower()
    if any(secret[name] and secret[name].lower() in hint for name in ("username", "password")):
        raise conflict("The hint holds the user name or the password. Remove it.")


async def create_test(
    session: AsyncSession,
    place: Place,
    profile: AuthProfile,
    body: StartTestIn,
    settings: Settings,
    cipher: CredentialCipher,
) -> AuthProfileTest:
    """Refuses whatever the worker would refuse, with an explanation."""
    zap = await session.get(ZapSettings, 1)
    method = next(m for m in capabilities(settings, zap).methods if m.method is profile.method)
    if not method.available:
        raise conflict("Authentication tests are not available for this method.")
    if not profile.enabled:
        raise conflict("The profile is disabled.")
    if profile.credential_ciphertext is None:
        raise conflict("The profile has no credentials yet.")
    _check_hint(profile, cipher)

    origins = body.allowed_origins
    configuration = configuration_adapter.validate_python(profile.configuration)
    verification = Verification.model_validate(profile.verification)
    for name, url in addresses(configuration, verification):
        if origin_of(url) not in origins:
            raise invalid(name, "is not in the scope of the target")

    now = utc_now()
    until = now + timedelta(seconds=_AUTHORIZED_SECONDS)
    if body.authorized_until is not None:
        until = min(until, body.authorized_until)
    if until <= now:
        raise conflict("The engagement is over.")

    if not (await check_transfer(method, zap, cipher, settings)).available:
        raise conflict("Check the connection and file transfer settings in ZAP.")

    if await zap_is_taken(session):
        raise conflict("ZAP runs a scan. Wait for its end.")
    await close_lost_tests(session, [profile.id])
    recent = AuthProfileTest.profile_id == profile.id
    if await session.scalar(
        select(func.count()).where(recent, AuthProfileTest.status.in_(_ACTIVE))
    ):
        raise conflict("A test of this profile is already running.")
    attempts = await session.scalar(
        select(func.count()).where(
            recent,
            AuthProfileTest.created_at > now - _TESTS_WINDOW,
            AuthProfileTest.started_at.is_not(None),
        )
    )
    if (attempts or 0) >= MAX_TESTS:
        minutes = int(_TESTS_WINDOW.total_seconds() // 60)
        raise conflict(f"No more than {MAX_TESTS} tests in {minutes} minutes: try again later.")
    test = AuthProfileTest(
        profile_id=profile.id,
        profile_revision=profile.revision,
        scope_revision=place.scope_revision,
        allowed_origins=origins,
        authorized_until=until,
        requested_by=place.actor_id,
    )
    session.add(test)
    await save(session, "A test of this profile is already running.")
    return test


# Reading


def _status(
    profile: AuthProfile,
    last: AuthProfileTest | None,
    judged: AuthProfileTest | None,
    current: tuple[int, str | None],
) -> AuthProfileStatus:
    if not profile.enabled or profile.archived_at or profile.deleted_at:
        return AuthProfileStatus.DISABLED
    if last and last.status in _ACTIVE:
        return AuthProfileStatus.TESTING
    if judged is None or judged.verdict is None or judged.finished_at is None:
        return AuthProfileStatus.NOT_TESTED
    tested = (judged.profile_revision, judged.scope_revision, judged.zap_fingerprint)
    if tested != (profile.revision, *current) or judged.finished_at < utc_now() - _FRESH:
        return AuthProfileStatus.STALE
    return AuthProfileStatus(judged.verdict)


def script_of(profile: AuthProfile) -> AuthScriptSummary | None:
    if profile.script_hash is None or profile.script_generated_at is None:
        return None
    approved = profile.script_approved_at is not None
    return AuthScriptSummary(
        status=AuthScriptStatus.APPROVED if approved else AuthScriptStatus.PENDING_APPROVAL,
        hash=profile.script_hash,
        generated_at=profile.script_generated_at,
        approved_at=profile.script_approved_at,
        approved_by=profile.script_approved_by,
    )


async def _latest(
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


async def describe(
    session: AsyncSession, place: Place, profiles: list[AuthProfile]
) -> list[AuthProfileOut]:
    await session.flush()
    ids = [profile.id for profile in profiles]
    await close_lost_tests(session, ids)
    last = await _latest(session, ids)
    judged = await _latest(session, ids, AuthProfileTest.verdict.is_not(None))
    verified = await _latest(session, ids, AuthProfileTest.verdict == AuthTestVerdict.VERIFIED)
    current = (place.scope_revision, fingerprint(await session.get(ZapSettings, 1)))
    return [
        AuthProfileOut.model_validate(
            {
                name: getattr(profile, name)
                for name in AuthProfileOut.model_fields
                if hasattr(profile, name)
            }
            | {
                "status": _status(profile, last.get(profile.id), judged.get(profile.id), current),
                "verified_at": (v := verified.get(profile.id)) and v.finished_at,
                "has_credentials": profile.credential_ciphertext is not None,
                "script": script_of(profile),
                "last_test": (t := last.get(profile.id)) and AuthTestOut.model_validate(t),
            }
        )
        for profile in profiles
    ]


async def search(
    session: AsyncSession,
    place: Place,
    text: str | None,
    method: AuthMethod | None,
    state: AuthProfileState,
) -> list[AuthProfile]:
    profiles = select(AuthProfile).where(place.owns())
    deleted, archived = AuthProfile.deleted_at.is_not(None), AuthProfile.archived_at.is_not(None)
    match state:
        case AuthProfileState.DELETED:
            profiles = profiles.where(deleted)
        case AuthProfileState.ARCHIVED:
            profiles = profiles.where(~deleted, archived)
        case AuthProfileState.ACTIVE:
            profiles = profiles.where(~deleted, ~archived)
    if method is not None:
        profiles = profiles.where(AuthProfile.method == method)
    if text and (words := text.strip()):
        columns = (AuthProfile.name, AuthProfile.role, AuthProfile.test_identity)
        profiles = profiles.where(or_(*(c.icontains(words, autoescape=True) for c in columns)))
    found = await session.scalars(profiles.order_by(func.lower(AuthProfile.name), AuthProfile.id))
    return list(found)
