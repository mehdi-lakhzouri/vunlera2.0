"""The session of a scan in the application: opened first, checked while ZAP works, and
closed at the end.

ZAP signs in again by itself when it notices that a session ended. When that fails, it
goes on without a word, as anybody: only the proof page tells.
"""

import asyncio
from collections.abc import Generator
from contextlib import contextmanager, suppress
from time import monotonic

from app.core.logging import get_logger
from app.integrations.zap.client import ZapCallError, ZapError
from app.modules.auth_profiles import signing
from app.modules.auth_profiles.enums import AuthMethod
from app.modules.auth_profiles.enums import AuthTestReason as Reason
from app.modules.auth_profiles.signing import Proof, SigningError
from app.modules.scans.enums import ScanError, ScanStep, ScanWarning
from app.modules.scans.execution import (
    PATIENCE_SECONDS,
    Execution,
    SignedIn,
    StopScanError,
)
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.schemas import ScanSignIn

logger = get_logger(__name__)

# Shorter than the silence after which a scan is taken for lost.
SIGN_IN_SECONDS = 120
_CHECK_EVERY = 60
_CLOSE_SECONDS = 30
_LOOK_SECONDS = 60
# Between two looks at an application that does not answer.
_WAIT_SECONDS = 10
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
            session.sign_ins, session.opened = 1, True
            await signing.sign_in(zap, account, context_id, script)
            proof = await signing.prove(zap, account, before)
            if not _is_expected(proof):
                proof = await signing.settle(zap, account, proof)
            if proof.problem is not None and not _is_expected(proof):
                raise SigningError(proof.problem)
    run.visitor = zap.visitor
    await run.go_on()


async def leave_to_browsers(run: Execution, context_id: str) -> None:
    """To call in a new session of ZAP. The user is there again, but not signed in: the
    browsers of the client spider sign in by themselves.

    ZAP writes what its browser shows during a sign-in in the map of the client spider,
    which only follows what is new there. It would skip the first pages, and their menus.
    """
    if (session := run.session) is None:
        return
    account = session.account
    await signing.make_user(session.zap, account, context_id, account.script)
    run.visitor = session.zap.visitor


async def sign_in_after_browsers(run: Execution) -> None:
    """The account was proven before: this is not one more sign-in for the user."""
    session = run.session
    if session is None or session.opened:
        return
    await run.go_on()
    session.opened = True
    # When it fails, the check signs in once more.
    with suppress(ZapCallError, TimeoutError):
        async with asyncio.timeout(SIGN_IN_SECONDS):
            await session.zap.sign_in()
    await check(run, now=True)


def _is_expected(proof: Proof) -> bool:
    """ZAP still holds the session of a test of the profile, but it is the same account."""
    return proof.problem is Reason.PREVIOUS_SESSION_ACTIVE and proof.page.identity_text is True


async def check(run: Execution, *, now: bool = False) -> None:
    """Every minute. A session that ended is opened again, and the scan stops if it cannot.
    An application that is being attacked may also stop answering: that is not a lost session.
    """
    session = run.session
    if session is None or not session.opened:
        return
    if not now and monotonic() - session.checked_at <= _CHECK_EVERY:
        return
    await run.show()
    with _told(run, session, ScanError.SESSION_LOST):
        problem = await _answer(run, session)
        if problem is Reason.LOGIN_FAILED:
            await run.show()
            async with asyncio.timeout(SIGN_IN_SECONDS):
                await _sign_in_again(session)
            await run.show()
            problem = await _answer(run, session)
            if problem is None:
                run.warn(ScanWarning.SIGNED_IN_AGAIN)
        if problem is not None:
            raise SigningError(problem)


async def _answer(run: Execution, session: SignedIn) -> Reason | None:
    """What is wrong with the session, once the application answers."""
    started = monotonic()
    while (problem := await _problem(session)) is Reason.TARGET_UNREACHABLE:
        if monotonic() - started > PATIENCE_SECONDS:
            break
        run.asks_again("application", problem.value)
        await run.go_on()
        await asyncio.sleep(_WAIT_SECONDS)
    return problem


async def _problem(session: SignedIn) -> Reason | None:
    try:
        async with asyncio.timeout(_LOOK_SECONDS):
            proof = await signing.check_session(session.zap, session.account)
    except (ZapCallError, TimeoutError):
        return Reason.TARGET_UNREACHABLE
    if proof.problem is Reason.LOGIN_FAILED and (
        proof.page.status == 0 or proof.page.status >= 500
    ):
        # It says nothing about the session.
        return Reason.TARGET_UNREACHABLE
    return proof.problem


async def _sign_in_again(session: SignedIn) -> None:
    if session.account.method is AuthMethod.MANUAL or session.sign_ins >= _MAX_SIGN_INS:
        raise SigningError(Reason.LOGIN_FAILED)
    session.sign_ins += 1
    try:
        await session.zap.sign_in()
    except ZapCallError:
        raise SigningError(Reason.LOGIN_FAILED) from None


async def sign_out(run: Execution) -> None:
    """Best effort, when nothing uses the session."""
    session = run.session
    if session is None or not session.opened:
        return
    closed: bool | None = False
    try:
        async with asyncio.timeout(_CLOSE_SECONDS):
            closed = await signing.sign_out(session.zap, session.account)
    except (ZapError, TimeoutError):
        pass
    session.opened = False
    if closed is False:
        logger.warning("The session was not closed", event_type="scan.session_not_closed")
