"""One authentication test, run by a Celery worker.

ZAP has a single session, so one test runs at a time. Every way out closes it, and the
next test repeats that work if it failed.
"""

import asyncio
import json
import re
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import update

from app.core.credentials import CredentialCipher, CredentialError
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.address import origin_of
from app.integrations.zap.authentication import Exchange, Params, ZapAuthentication
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.instance import ZapBusyError, recover, zap_alone
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.enums import (
    AuthMethod,
    AuthTestStatus,
    AuthTestStep,
    AuthTestVerdict,
)
from app.modules.auth_profiles.enums import AuthTestReason as Reason
from app.modules.auth_profiles.readiness import capabilities, fingerprint
from app.modules.auth_profiles.schemas import (
    AiConfiguration,
    BrowserConfiguration,
    Configuration,
    FormConfiguration,
    JsonConfiguration,
    ManualConfiguration,
    Observations,
    PageObservation,
    Verification,
    addresses,
    configuration_adapter,
)
from app.modules.auth_profiles.scripts import ScriptError, check_script, hash_of
from app.modules.auth_profiles.tables import AuthProfile, AuthProfileTest

logger = get_logger(__name__)

RUN_SECONDS = 210
_CLEANUP_SECONDS = 25
_RECOVERY_SECONDS = 35
# A test that runs for longer than this lost its worker.
LOST_AFTER_SECONDS = 300
_FIREFOX = "firefox-headless"
_HTML = re.compile(r"^content-type:[ \t]*text/html", re.IGNORECASE | re.MULTILINE)
_CHALLENGE = re.compile(
    r"captcha|cf-turnstile|one[- ]time (code|password)|verification code|authenticator app"
    r"|two[- ](factor|step)|autocomplete=.one-time-code",
    re.IGNORECASE,
)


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
    profile: AuthProfile
    zap: ZapSettings
    configuration: Configuration
    verification: Verification
    origins: list[str]
    username: str
    password: str
    cookies: dict[str, str]
    seen: Observations = field(default_factory=Observations)
    # Written by the AI, and accepted by our own checks.
    script: str | None = None

    def saw(self, **changes: Any) -> None:
        self.seen = self.seen.model_copy(update=changes)


type _Verdict = tuple[AuthTestVerdict, Reason | None]


def _failed(reason: Reason) -> _Verdict:
    return AuthTestVerdict.FAILED, reason


def _inconclusive(reason: Reason) -> _Verdict:
    return AuthTestVerdict.INCONCLUSIVE, reason


async def run_test(resources: Resources, test_id: UUID) -> None:
    try:
        async with _zap_alone(resources, test_id):
            await _run(resources, test_id)
    except _NothingToDoError:
        return
    except _StopError as stop:
        await _finish(resources, test_id, stop.status, reason=stop.reason)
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
            zap = ZapAuthentication(client, str(test_id), timeout_seconds=RUN_SECONDS)
            async with asyncio.timeout(_RECOVERY_SECONDS):
                # What a scan may have left.
                if not await recover(resources, job.zap, zap):
                    raise _StopError(Reason.ZAP_ERROR)
            async with asyncio.timeout(_CLEANUP_SECONDS):
                if (
                    job.profile.method is AuthMethod.AI_ASSISTED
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
        configuration = configuration_adapter.validate_python(profile.configuration)
        verification = Verification.model_validate(profile.verification)
        if any(origin_of(url) not in origins for _, url in addresses(configuration, verification)):
            raise _StopError(Reason.NOT_ALLOWED)
        try:
            cipher = CredentialCipher(settings.credential_encryption_key)
            secret = cipher.decrypt(profile.credential_ciphertext).get_secret_value()
        except CredentialError:
            raise _StopError(Reason.CREDENTIALS_UNREADABLE) from None
        test.status = AuthTestStatus.RUNNING
        test.step = AuthTestStep.PREPARING
        test.started_at = datetime.now(UTC)
        test.zap_fingerprint = fingerprint(zap)
    return _Job(
        test,
        profile,
        zap,
        configuration,
        verification,
        origins,
        **json.loads(secret),
    )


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


def _method_of(job: _Job, script: str | None) -> tuple[str, Params]:
    if script:
        return "clientScriptBasedAuthentication", {"scriptName": script}
    match job.configuration:
        case (BrowserConfiguration() | AiConfiguration()) as browser:
            fields = {
                "loginPageUrl": browser.login_url,
                "browserId": _FIREFOX,
                "loginPageWait": str(browser.wait_seconds),
            }
            if isinstance(browser, AiConfiguration):
                return "aiAssistedAuthentication", fields | {"hint": browser.hint}
            return "browserBasedAuthentication", fields
        case (FormConfiguration() | JsonConfiguration()) as form:
            kind = "json" if isinstance(form, JsonConfiguration) else "form"
            fields = {"loginUrl": form.login_url, "loginRequestData": form.request_body}
            return f"{kind}BasedAuthentication", fields
        case ManualConfiguration():
            return "manualAuthentication", {}
        case http:
            origin = origin_of(job.verification.proof_url) or ""
            scheme, _, host = origin.partition("://")
            name, _, port = host.partition(":")
            port = port or ("443" if scheme == "https" else "80")
            fields = {"hostname": name, "realm": http.realm, "port": port}
            return "httpAuthentication", fields


def _session_of(configuration: Configuration) -> tuple[str, Params]:
    """ZAP only detects the session of a browser."""
    match configuration:
        case BrowserConfiguration() | AiConfiguration():
            return "autoDetectSessionManagement", {}
        case JsonConfiguration(token_path=path) if path:
            token = f"{configuration.token_prefix}{{%json:{path}%}}"
            header = f"{configuration.token_header}:{token}"
            return "headerBasedSessionManagement", {"headers": header}
        case FormConfiguration() | JsonConfiguration() | ManualConfiguration():
            return "cookieBasedSessionManagement", {}
        case _:
            return "httpAuthSessionManagement", {}


def _look(exchange: Exchange, verification: Verification) -> PageObservation:
    body = exchange.response_body

    def holds(text: str | None) -> bool | None:
        return None if text is None else text in body

    return PageObservation(
        status=exchange.status,
        logged_in_text=verification.logged_in_text in body,
        logged_out_text=holds(verification.logged_out_text),
        identity_text=holds(verification.identity_text),
    )


async def _attempt(resources: Resources, job: _Job, zap: ZapAuthentication) -> _Verdict:
    proof_url = job.verification.proof_url
    await _enter(resources, job, AuthTestStep.CHECKING_ANONYMOUS)
    try:
        anonymous = _look(await zap.request(proof_url), job.verification)
    except ZapCallError:
        raise _StopError(Reason.TARGET_UNREACHABLE) from None
    job.saw(anonymous=anonymous)
    if anonymous.logged_in_text:
        return _inconclusive(Reason.PROOF_IS_PUBLIC)
    before = await zap.count_exchanges()

    await _enter(resources, job, AuthTestStep.SIGNING_IN)
    script = await _approved_script(job, zap)
    await zap.configure(
        job.origins,
        _method_of(job, script),
        _session_of(job.configuration),
        (proof_url, job.verification.logged_in_text),
    )
    if job.profile.method is AuthMethod.MANUAL:
        await zap.set_cookies(proof_url, job.cookies)
    else:
        await zap.set_password(job.username, job.password)
        await zap.sign_in()
        if isinstance(job.configuration, AiConfiguration) and not script:
            job.saw(used_ai=True)
            script = await _generated_script(job, zap)
            if script:
                # The AI signed in with its own browser. The script opens the session of
                # the user, and proves that it works. Later uses need an approval.
                await zap.sign_in()

    await _enter(resources, job, AuthTestStep.VERIFYING)
    try:
        return await _verify(job, zap, before)
    finally:
        if script:
            with suppress(ZapError):
                await zap.remove_script(script)


async def _approved_script(job: _Job, zap: ZapAuthentication) -> str | None:
    profile = job.profile
    if profile.script_content is None or profile.script_approved_at is None:
        return None
    if hash_of(profile.script_content) != profile.script_hash:
        raise _StopError(Reason.SCRIPT_REFUSED)
    _check_script(job, profile.script_content)
    name = f"vunlera-{profile.id}"
    await zap.load_script(name, profile.script_content)
    return name


async def _generated_script(job: _Job, zap: ZapAuthentication) -> str | None:
    name = await zap.generated_script()
    if name is None:
        if not await zap.ai_answered():
            raise _StopError(Reason.AI_UNAVAILABLE)
        return None
    content = await zap.download_script(name)
    try:
        _check_script(job, content)
    except _StopError:
        with suppress(ZapError):
            await zap.remove_script(name)
        raise
    job.script = content
    return name


def _check_script(job: _Job, content: str) -> None:
    try:
        check_script(content, job.origins, (job.username, job.password))
    except ScriptError as error:
        logger.warning(
            "Authentication script refused",
            event_type="auth_test.script_refused",
            reason=str(error),
        )
        raise _StopError(Reason.SCRIPT_REFUSED) from None


async def _verify(job: _Job, zap: ZapAuthentication, before: int) -> _Verdict:
    polled = await zap.poll()
    page = _look(polled, job.verification)
    job.saw(authenticated=page)
    signed_in = (
        polled.poll_successful
        and page.logged_in_text
        and not page.logged_out_text
        and page.status < 400
    )

    outside: set[str] = set()
    leftover: str | None = None
    challenged = first = False
    async for exchange in zap.exchanges(after=before):
        origin = origin_of(exchange.url)
        if origin not in job.origins:
            outside.add(origin or "unknown")
            continue
        if not first:
            first, leftover = True, exchange.cookie
        if _HTML.search(exchange.response_header):
            # The last page decides.
            challenged = bool(_CHALLENGE.search(exchange.response_body))

    if outside:
        job.saw(out_of_scope_origins=sorted(outside)[:20])
        return _failed(Reason.OUT_OF_SCOPE)
    if leftover and job.profile.method is not AuthMethod.MANUAL:
        # The browser of ZAP starts empty, but ZAP adds the cookies of earlier tests to its
        # requests. If they still open a session, this test proves nothing.
        replayed = await zap.request(job.verification.proof_url, cookie=leftover)
        if _look(replayed, job.verification).logged_in_text:
            await _sign_out(job, zap)
            return _inconclusive(Reason.PREVIOUS_SESSION_ACTIVE)
    if not signed_in:
        return _failed(Reason.CHALLENGE if challenged else Reason.LOGIN_FAILED)
    await _sign_out(job, zap)
    if page.identity_text is False:
        return _failed(Reason.IDENTITY_MISMATCH)
    return AuthTestVerdict.VERIFIED, None


async def _sign_out(job: _Job, zap: ZapAuthentication) -> None:
    """Closes the session in the application. A pasted one must survive: it is used again."""
    if job.verification.logout_url is None or job.profile.method is AuthMethod.MANUAL:
        return
    await zap.poll(job.verification.logout_url)
    after = await zap.poll(job.verification.proof_url)
    job.saw(session_closed=not _look(after, job.verification).logged_in_text)
