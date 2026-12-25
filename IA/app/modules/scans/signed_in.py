"""The session of a scan in the application: opened first, checked while ZAP works, and
closed at the end.

ZAP signs in again by itself when it notices that a session ended. When that fails, it
goes on without a word, as anybody: only the proof page tells.
"""

import asyncio
from collections.abc import Generator
from contextlib import contextmanager
from time import monotonic

from app.core.logging import get_logger
from app.integrations.zap.client import ZapCallError, ZapError
from app.modules.auth_profiles import signing
from app.modules.auth_profiles.enums import AuthMethod
from app.modules.auth_profiles.enums import AuthTestReason as Reason
from app.modules.auth_profiles.signing import Proof, SigningError
from app.modules.scans.enums import ScanError, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, SignedIn, StopScanError
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.schemas import ScanSignIn

logger = get_logger(__name__)

# Shorter than the silence after which a scan is taken for lost.
SIGN_IN_SECONDS = 120
_CHECK_EVERY = 60
_CLOSE_SECONDS = 30
# An application that is being attacked may stop answering for a moment.
_SECOND_LOOK_SECONDS = 10
# An application may lock an account.
_MAX_SIGN_INS = 5


def state(problem: Reason | None, sign_ins: int = 0) -> ScanSignIn:
    return ScanSignIn(
        signed_in=problem is None and sign_ins > 0,
        reason=problem,
        checked_at=utc_now(),
        sign_ins=sign_ins,
    )


@contextmanager
def _told(run: Execution, session: SignedIn, error: ScanError) -> Generator[None]:
    """Whatever happens, the summary says whether the scan is signed in, and why not."""
    problem: Reason | None = None
    try:
        yield
    except SigningError as refused:
        problem = refused.reason
    except TimeoutError:
        problem = Reason.TIMED_OUT
    session.checked_at = monotonic()
    run.counted(sign_in=state(problem, session.sign_ins))
    if problem is not None:
        raise StopScanError(error)


async def look_before(run: Execution) -> None:
    """The proof page must refuse anybody, and the login page stay in the scope. To call
    outside any context.
    """
    if (session := run.session) is None:
        return
    with _told(run, session, ScanError.SIGN_IN_FAILED):
        async with asyncio.timeout(SIGN_IN_SECONDS):
            page = await signing.look_without_account(session.zap, session.account)
            if page.logged_in_text:
                raise SigningError(Reason.PROOF_IS_PUBLIC)
            if await signing.leaves_scope(session.zap, session.account) is not None:
                raise SigningError(Reason.OUT_OF_SCOPE)


async def sign_in(run: Execution, context_id: str) -> None:
    if (session := run.session) is None:
        return
    zap, account = session.zap, session.account
    # ZAP cannot interrupt a sign-in: a cancellation waits for its end.
    await run.enter(ScanStep.SIGNING_IN)
    with _told(run, session, ScanError.SIGN_IN_FAILED):
        async with asyncio.timeout(SIGN_IN_SECONDS):
            before = await zap.count_exchanges()
            if account.script and not await run.client.supports_file_transfer():
                raise SigningError(Reason.NOT_ALLOWED)
            script = await signing.load_approved_script(zap, account)
            session.sign_ins = 1
            await signing.sign_in(zap, account, context_id, script)
            proof = await signing.prove(zap, account, before)
            if proof.problem is not None and not _is_expected(proof):
                raise SigningError(proof.problem)
    run.visitor = zap.visitor
    await run.go_on()


def _is_expected(proof: Proof) -> bool:
    """ZAP still holds the session of a test of the profile, but it is the same account."""
    return proof.problem is Reason.PREVIOUS_SESSION_ACTIVE and proof.page.identity_text is True


async def check(run: Execution, *, now: bool = False) -> None:
    """Every minute. A session that ended is opened again, and the scan stops if it cannot."""
    session = run.session
    if session is None or not (now or monotonic() - session.checked_at > _CHECK_EVERY):
        return
    await run.show()
    with _told(run, session, ScanError.SESSION_LOST):
        async with asyncio.timeout(SIGN_IN_SECONDS):
            problem = await _problem(session)
            if problem is Reason.TARGET_UNREACHABLE:
                await asyncio.sleep(_SECOND_LOOK_SECONDS)
                problem = await _problem(session)
            if problem is Reason.LOGIN_FAILED:
                await _sign_in_again(session)
                problem = await _problem(session)
                if problem is None:
                    run.warn(ScanWarning.SIGNED_IN_AGAIN)
            if problem is not None:
                raise SigningError(problem)


async def _problem(session: SignedIn) -> Reason | None:
    try:
        return (await signing.check_session(session.zap, session.account)).problem
    except ZapCallError:
        return Reason.TARGET_UNREACHABLE


async def _sign_in_again(session: SignedIn) -> None:
    if session.account.method is AuthMethod.MANUAL or session.sign_ins >= _MAX_SIGN_INS:
        raise SigningError(Reason.LOGIN_FAILED)
    session.sign_ins += 1
    try:
        await session.zap.sign_in()
    except ZapCallError:
        raise SigningError(Reason.LOGIN_FAILED) from None


async def sign_out(run: Execution) -> None:
    """Best effort, once nothing uses the session any more."""
    session = run.session
    if session is None or session.sign_ins == 0:
        return
    closed: bool | None = False
    try:
        async with asyncio.timeout(_CLOSE_SECONDS):
            closed = await signing.sign_out(session.zap, session.account)
    except (ZapError, TimeoutError):
        pass
    if closed is False:
        logger.warning("The session was not closed", event_type="scan.session_not_closed")
