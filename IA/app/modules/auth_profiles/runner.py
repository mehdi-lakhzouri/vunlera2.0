"""One authentication test, run by a Celery worker.

ZAP has a single session, so one test runs at a time. Every way out closes it, and the
next test repeats that work if it failed.
"""

import asyncio
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import update

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.authentication import ZapAuthentication
from app.integrations.zap.client import ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.instance import ZapBusyError, recover, zap_alone
from app.integrations.zap.session import OWN_PREFIX, inside
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles import signing
from app.modules.auth_profiles.enums import (
    AuthMethod,
    AuthTestStatus,
    AuthTestStep,
    AuthTestVerdict,
)
from app.modules.auth_profiles.enums import AuthTestReason as Reason
from app.modules.auth_profiles.readiness import capabilities, fingerprint
from app.modules.auth_profiles.schemas import AiConfiguration, Observations
from app.modules.auth_profiles.scripts import hash_of
from app.modules.auth_profiles.signing import Account, SigningError
from app.modules.auth_profiles.tables import AuthProfile, AuthProfileTest

logger = get_logger(__name__)

RUN_SECONDS = 210
_CLEANUP_SECONDS = 25
_RECOVERY_SECONDS = 35
# A test that runs for longer than this lost its worker.
LOST_AFTER_SECONDS = 300
_INCONCLUSIVE = {Reason.PROOF_IS_PUBLIC, Reason.PREVIOUS_SESSION_ACTIVE}


class _StopError(Exception):
    """The test ends here, without a verdict."""

    def __init__(self, reason: Reason | None, status: AuthTestStatus = AuthTestStatus.FAILED):
        super().__init__(reason)
        self.reason = reason
        self.status = status


class _NothingToDoError(Exception):
    """Delivered twice, cancelled, or purged."""


@dataclass(slots=True)
class _Job:
    test: AuthProfileTest
    account: Account
    zap: ZapSettings
    seen: Observations = field(default_factory=Observations)
    # Written by the AI, and accepted by our own checks.
    script: str | None = None

    def saw(self, **changes: Any) -> None:
        self.seen = self.seen.model_copy(update=changes)


type _Verdict = tuple[AuthTestVerdict, Reason | None]


def _judge(problem: Reason | None) -> _Verdict:
    if problem is None:
        return AuthTestVerdict.VERIFIED, None
    unsure = problem in _INCONCLUSIVE
    return AuthTestVerdict.INCONCLUSIVE if unsure else AuthTestVerdict.FAILED, problem


async def run_test(resources: Resources, test_id: UUID) -> None:
    try:
        async with _zap_alone(resources, test_id):
            await _run(resources, test_id)
    except _NothingToDoError:
        return
    except _StopError as stop:
        await _finish(resources, test_id, stop.status, reason=stop.reason)
    except SigningError as refused:
        await _finish(resources, test_id, AuthTestStatus.FAILED, reason=refused.reason)
    except Exception as error:
        _log_failure(error)
        await _finish(resources, test_id, AuthTestStatus.FAILED, reason=Reason.INTERNAL_ERROR)


def _log_failure(error: Exception) -> None:
    """Its message and its variables may hold what ZAP answered."""
    trace = error.__traceback__
    while trace and trace.tb_next:
        trace = trace.tb_next
    logger.error(
        "Authentication test failed",
        event_type="auth_test.error",
        error_type=type(error).__name__,
        line=f"{trace.tb_frame.f_code.co_name}:{trace.tb_lineno}" if trace else None,
    )


@asynccontextmanager
async def _zap_alone(resources: Resources, test_id: UUID) -> AsyncGenerator[None]:
    async with resources.database.sessions() as session:
        test = await session.get(AuthProfileTest, test_id)
    if test is None or test.status is not AuthTestStatus.QUEUED:
        raise _NothingToDoError
    patience = (test.authorized_until - datetime.now(UTC)).total_seconds()
    if patience <= 0:
        raise _StopError(Reason.AUTHORIZATION_EXPIRED)
    try:
        async with zap_alone(
            resources, lease_seconds=LOST_AFTER_SECONDS, patience_seconds=patience
        ):
            yield
    except ZapBusyError:
        raise _StopError(Reason.ZAP_BUSY) from None


async def _run(resources: Resources, test_id: UUID) -> None:
    job = await _claim(resources, test_id)
    cipher = CredentialCipher(resources.settings.credential_encryption_key)
    status, verdict, reason = AuthTestStatus.SUCCEEDED, None, None
    try:
        async with open_zap(job.zap, cipher, resources.settings) as client:
            # The browser needs a while, and ZAP answers once it is done.
            zap = ZapAuthentication(
                client, f"{OWN_PREFIX}auth-{test_id}", timeout_seconds=RUN_SECONDS
            )
            async with asyncio.timeout(_RECOVERY_SECONDS):
                # What a scan may have left.
                if not await recover(resources, job.zap, zap):
                    raise _StopError(Reason.ZAP_ERROR)
            async with asyncio.timeout(_CLEANUP_SECONDS):
                if (
                    job.account.method is AuthMethod.AI_ASSISTED
                    and not await client.supports_file_transfer()
                ):
                    raise _StopError(Reason.NOT_ALLOWED)
                if await zap.holds_foreign_work():
                    raise _StopError(Reason.ZAP_IN_USE)
            try:
                async with asyncio.timeout(RUN_SECONDS):
                    await zap.reset()
                    verdict, reason = await _attempt(resources, job, zap)
            finally:
                job.saw(zap_cleaned=await _clean(zap))
    except _StopError as stop:
        status, verdict, reason = stop.status, None, stop.reason
    except SigningError as refused:
        status, verdict, reason = AuthTestStatus.FAILED, None, refused.reason
    except ZapError as error:
        logger.warning(
            "ZAP failed during an authentication test",
            event_type="auth_test.zap_error",
            status=error.status.value,
            reason=error.message,
        )
        status, verdict, reason = AuthTestStatus.FAILED, None, Reason.ZAP_ERROR
    except TimeoutError:
        status, verdict, reason = AuthTestStatus.TIMED_OUT, None, Reason.TIMED_OUT
    except Exception as error:
        _log_failure(error)
        status, verdict, reason = AuthTestStatus.FAILED, None, Reason.INTERNAL_ERROR
    await _finish(resources, test_id, status, verdict, reason, job)


async def _clean(zap: ZapAuthentication) -> bool:
    """The context, the history and the tokens. False: the next test does it."""
    try:
        async with asyncio.timeout(_CLEANUP_SECONDS):
            for attempt in range(3):
                await asyncio.sleep(attempt)
                with suppress(ZapError):
                    await zap.reset()
                    return True
    except TimeoutError:
        pass
    logger.warning("ZAP could not be cleaned", event_type="auth_test.cleanup_failed")
    return False


# The database


async def _claim(resources: Resources, test_id: UUID) -> _Job:
    """Checks everything again: the test may have waited."""
    settings = resources.settings
    async with resources.database.sessions.begin() as session:
        test = await session.get(AuthProfileTest, test_id, with_for_update=True)
        if test is None or test.status is not AuthTestStatus.QUEUED:
            raise _NothingToDoError
        if test.authorized_until <= datetime.now(UTC):
            raise _StopError(Reason.AUTHORIZATION_EXPIRED)
        profile = await session.get_one(AuthProfile, test.profile_id)
        zap = await session.get(ZapSettings, 1)
        found = capabilities(settings, zap)
        ready = any(m.method is profile.method and m.available for m in found.methods)
        usable = profile.enabled and not (profile.archived_at or profile.deleted_at)
        origins = test.allowed_origins
        if zap is None or not (ready and usable and origins) or not profile.credential_ciphertext:
            raise _StopError(Reason.NOT_ALLOWED)
        if profile.revision != test.profile_revision:
            raise _StopError(Reason.NOT_ALLOWED)
        cipher = CredentialCipher(settings.credential_encryption_key)
        account = signing.open_account(profile, origins, cipher)
        test.status = AuthTestStatus.RUNNING
        test.step = AuthTestStep.PREPARING
        test.started_at = datetime.now(UTC)
        test.zap_fingerprint = fingerprint(zap)
    return _Job(test, account, zap)


async def _enter(resources: Resources, job: _Job, step: AuthTestStep) -> None:
    """Between two steps: ZAP cannot interrupt a sign-in that has started."""
    async with resources.database.sessions.begin() as session:
        test = await session.get(AuthProfileTest, job.test.id, with_for_update=True)
        if test is None or test.status is not AuthTestStatus.RUNNING or test.cancel_requested_at:
            raise _StopError(None, AuthTestStatus.CANCELLED)
        test.step = step


async def _finish(
    resources: Resources,
    test_id: UUID,
    status: AuthTestStatus,
    verdict: AuthTestVerdict | None = None,
    reason: Reason | None = None,
    job: _Job | None = None,
) -> None:
    async with resources.database.sessions.begin() as session:
        test = await session.get(AuthProfileTest, test_id, with_for_update=True)
        if test is None or test.finished_at:
            return
        if test.cancel_requested_at:
            # Its verdict is not a proof: whoever cancelled had a reason.
            status, verdict, reason = AuthTestStatus.CANCELLED, None, None
        test.status, test.verdict, test.reason = status, verdict, reason
        test.step, test.finished_at = None, datetime.now(UTC)
        if job:
            test.observations = job.seen.model_dump(mode="json")
        if job and job.script and verdict is AuthTestVerdict.VERIFIED:
            await session.execute(
                update(AuthProfile)
                .where(AuthProfile.id == test.profile_id)
                # A script made for another configuration is of no use.
                .where(AuthProfile.revision == test.profile_revision)
                .values(
                    script_content=job.script,
                    script_hash=hash_of(job.script),
                    script_generated_at=test.finished_at,
                    script_approved_at=None,
                    script_approved_by=None,
                )
            )
    logger.info(
        "Authentication test finished",
        event_type="auth_test.finished",
        test_id=str(test_id),
        status=status.value,
        verdict=verdict and verdict.value,
        reason=reason and reason.value,
    )


# The test itself


async def _attempt(resources: Resources, job: _Job, zap: ZapAuthentication) -> _Verdict:
    account = job.account
    await _enter(resources, job, AuthTestStep.CHECKING_ANONYMOUS)
    job.saw(anonymous=await signing.look_without_account(zap, account))
    if job.seen.anonymous and job.seen.anonymous.logged_in_text:
        return _judge(Reason.PROOF_IS_PUBLIC)
    if (outside := await signing.leaves_scope(zap, account)) is not None:
        job.saw(out_of_scope_origins=[outside])
        return _judge(Reason.OUT_OF_SCOPE)
    before = await zap.count_exchanges()

    await _enter(resources, job, AuthTestStep.SIGNING_IN)
    script = await signing.load_approved_script(zap, account)
    context = await zap.open_context(zap.name, [inside(origin) for origin in account.origins])
    await signing.sign_in(zap, account, context, script)
    if isinstance(account.configuration, AiConfiguration) and not script:
        job.saw(used_ai=True)
        script = await _generated_script(job, zap)
        if script:
            # The AI signed in with its own browser. The script opens the session of
            # the user, and proves that it works. Later uses need an approval.
            await zap.sign_in()

    await _enter(resources, job, AuthTestStep.VERIFYING)
    try:
        return await _verify(resources, job, zap, before)
    finally:
        if script:
            with suppress(ZapError):
                await zap.remove_script(script)


async def _generated_script(job: _Job, zap: ZapAuthentication) -> str | None:
    name = await zap.generated_script()
    if name is None:
        if not await zap.ai_answered():
            raise _StopError(Reason.AI_UNAVAILABLE)
        return None
    content = await zap.download_script(name)
    try:
        signing.refuse_dangerous_script(job.account, content)
    except SigningError:
        with suppress(ZapError):
            await zap.remove_script(name)
        raise
    job.script = content
    return name


async def _verify(resources: Resources, job: _Job, zap: ZapAuthentication, before: int) -> _Verdict:
    account = job.account
    proof = await signing.prove(zap, account, before)
    # Without a script, signing in again would ask the AI again.
    replayable = account.method is not AuthMethod.AI_ASSISTED or job.script or account.script
    if proof.leftover and replayable:
        await _enter(resources, job, AuthTestStep.VERIFYING)
        proof = await signing.settle(zap, account, proof)
    job.saw(authenticated=proof.page, out_of_scope_origins=list(proof.outside))
    if proof.signed_in and proof.problem is not Reason.OUT_OF_SCOPE:
        job.saw(session_closed=await signing.sign_out(zap, account))
    return _judge(proof.problem)
