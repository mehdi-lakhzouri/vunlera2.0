"""One scan, run by a Celery worker, from the queue to its last status.

Whatever happens, ZAP is stopped and put back in order before the scan is over. When it
cannot be, the scan says so, and ZAP is not used again until that is done.
"""

import asyncio
from dataclasses import dataclass, field
from time import monotonic
from typing import Any
from uuid import UUID

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.authentication import ZapAuthentication
from app.integrations.zap.borrowing import Borrowed
from app.integrations.zap.client import ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.instance import (
    STOP_SECONDS,
    Lease,
    ZapBusyError,
    ZapLostError,
    stop_everything,
    tidy,
    zap_alone,
)
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.signing import SigningError, open_account
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.findings import evidence
from app.modules.findings.linking import link_results
from app.modules.scans import signed_in
from app.modules.scans.attack import attack
from app.modules.scans.checks import execution_issues, frozen_configuration
from app.modules.scans.collection import Found, collect
from app.modules.scans.enums import ScanError, ScanStatus, ScanStep, ScanWarning
from app.modules.scans.execution import PATIENCE_SECONDS, Execution, SignedIn, StopScanError
from app.modules.scans.lifecycle import SILENT_SECONDS, move, utc_now
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.preparation import prepare
from app.modules.scans.schemas import ScanAttackRule, ScanSummary
from app.modules.scans.stages import POLL_SECONDS, analyse, explore
from app.modules.scans.tables import Scan
from app.modules.validation.automatic import analyse_findings

logger = get_logger(__name__)

# An authentication test may hold ZAP for five minutes.
_PATIENCE_SECONDS = 320
_CALL_SECONDS = 30


@dataclass(slots=True)
class _Outcome:
    status: ScanStatus = ScanStatus.COMPLETED
    error: ScanError | None = None
    # Nothing runs in ZAP. Once the scan has changed ZAP, only ZAP can confirm it.
    stopped: bool = True
    summary: ScanSummary = field(default_factory=ScanSummary)
    found: Found = field(default_factory=Found)
    exchanges: list[dict[str, Any]] = field(default_factory=list[dict[str, Any]])
    attack_rules: list[ScanAttackRule] | None = None

    def fail(self, error: ScanError, status: ScanStatus = ScanStatus.FAILED) -> None:
        self.status, self.error = status, error


async def run_scan(resources: Resources, scan_id: UUID) -> None:
    outcome = _Outcome()
    try:
        if not await _is_queued(resources, scan_id):
            # Delivered twice, cancelled or purged.
            return
        async with zap_alone(
            resources, lease_seconds=SILENT_SECONDS, patience_seconds=_PATIENCE_SECONDS
        ) as lease:
            run = await _claim(resources, scan_id, lease)
            if run is None:
                return
            await _execute(run, outcome)
    except ZapBusyError:
        outcome.fail(ScanError.ZAP_BUSY)
    except StopScanError as stop:
        outcome.fail(stop.error or ScanError.INTERNAL_ERROR)
    except SigningError as refused:
        outcome.summary = ScanSummary(sign_in=signed_in.state(refused.reason))
        outcome.fail(ScanError.SIGN_IN_FAILED)
    except Exception as error:
        _log_failure(error)
        outcome.fail(ScanError.INTERNAL_ERROR)
    await _finish(resources, scan_id, outcome)


def _log_failure(error: Exception) -> None:
    """Its message and its variables may hold what ZAP or the application answered."""
    trace = error.__traceback__
    while trace and trace.tb_next:
        trace = trace.tb_next
    logger.error(
        "Scan failed",
        event_type="scan.error",
        error_type=type(error).__name__,
        line=f"{trace.tb_frame.f_code.co_name}:{trace.tb_lineno}" if trace else None,
    )


async def _is_queued(resources: Resources, scan_id: UUID) -> bool:
    async with resources.database.sessions() as session:
        scan = await session.get(Scan, scan_id)
    return scan is not None and scan.status is ScanStatus.QUEUED


async def _claim(resources: Resources, scan_id: UUID, lease: Lease) -> Execution | None:
    """Checks everything again: the scan may have waited."""
    settings = resources.settings
    async with resources.database.sessions.begin() as session:
        now = utc_now()
        claimed = await move(
            session, ScanStatus.RUNNING, Scan.id == scan_id, started_at=now, heartbeat_at=now
        )
        if not claimed:
            return None
        scan = await session.get_one(Scan, scan_id)
    configuration = frozen_configuration(scan)
    if configuration is None:
        raise StopScanError(ScanError.CONFIGURATION_ALTERED)
    async with resources.database.sessions() as session:
        row = await session.get(ZapSettings, 1)
        issues = await execution_issues(session, configuration, settings)
        profile = None
        if configuration.authentication is not None:
            profile = await session.get(AuthProfile, configuration.authentication.id)
    if row is None or issues or scan.authorized_until is None:
        logger.warning(
            "The scan is no longer allowed",
            event_type="scan.refused",
            scan_id=str(scan_id),
            why=[message for _, message in issues],
        )
        raise StopScanError(ScanError.NOT_ALLOWED)
    cipher = CredentialCipher(settings.credential_encryption_key)
    try:
        client = open_zap(row, cipher, settings)
        account = profile and open_account(profile, configuration.scope.allowed_origins, cipher)
    except ZapError:
        raise StopScanError(ScanError.ZAP_ERROR) from None
    run = Execution(
        resources=resources,
        scan_id=scan_id,
        configuration=configuration,
        authorized_until=scan.authorized_until,
        row=row,
        client=client,
        zap=ZapSession(client, _CALL_SECONDS),
        lease=lease,
        perimeter=Perimeter(configuration.scope),
    )
    if account is not None:
        zap = ZapAuthentication(client, run.own_name, signed_in.SIGN_IN_SECONDS)
        run.session = SignedIn(zap, account)
    return run


async def _execute(run: Execution, outcome: _Outcome) -> None:
    end = _close
    async with run.client:
        try:
            await prepare(run)
            await explore(run)
            if run.configuration.passive_scan is not None:
                await analyse(run, run.configuration.passive_scan)
            if run.configuration.active_scan is not None:
                await attack(run, run.configuration.active_scan)
            await signed_in.check(run, now=True)
        except StopScanError as stop:
            # Without an error: a cancellation, which `_finish` finds in the database.
            outcome.fail(stop.error or ScanError.INTERNAL_ERROR, stop.status)
        except ZapError as error:
            logger.warning("ZAP failed during a scan", event_type="scan.zap_error", why=str(error))
            outcome.fail(ScanError.ZAP_ERROR)
        except ZapLostError:
            outcome.fail(ScanError.ZAP_ERROR)
            end = _leave
        except Exception as error:
            _log_failure(error)
            outcome.fail(ScanError.INTERNAL_ERROR)
        if run.borrowed is not None:
            outcome.stopped = False
            await end(run, outcome, run.borrowed)
    if outcome.status is ScanStatus.COMPLETED:
        run.counted(partial=False)
    outcome.summary, outcome.attack_rules = run.summary, run.attack_rules


async def _leave(run: Execution, outcome: _Outcome, borrowed: Borrowed) -> None:
    """The lease cannot be renewed. Somebody else may use ZAP by now, after cleaning what
    this scan left. When it is only Redis that does not answer, ZAP is still ours for a
    while: long enough to stop it.
    """
    run.warn(ScanWarning.ZAP_NOT_CLEANED)
    if not outcome.stopped and run.lease.lasts(STOP_SECONDS):
        outcome.stopped = await stop_everything(run.zap, borrowed) and not run.importing


async def _close(run: Execution, outcome: _Outcome, borrowed: Borrowed) -> None:
    """Stops ZAP, keeps what it found, then leaves it as it was."""
    try:
        run.step = ScanStep.COLLECTING
        await run.show()
        outcome.stopped = await stop_everything(run.zap, borrowed) and not run.importing
        if outcome.stopped and run.explored:
            await _collect(run, outcome)
            # The last moment: ZAP forgets everything right after.
            outcome.exchanges = await evidence.from_zap(run, outcome.found)
        run.step = ScanStep.CLEANING
        await run.show()
        if outcome.stopped:
            await signed_in.sign_out(run)
            await run.show()
        clean = await tidy(run.resources, run.row, run.zap, borrowed)
    except Exception as error:
        # Redis or PostgreSQL. `borrowed` is still stored: the next use of ZAP cleans it.
        _log_failure(error)
        clean = False
        if run.step is ScanStep.COLLECTING and outcome.status is ScanStatus.COMPLETED:
            # Some results may be missing.
            lost = isinstance(error, ZapLostError)
            outcome.fail(ScanError.ZAP_ERROR if lost else ScanError.INTERNAL_ERROR)
        await _leave(run, outcome, borrowed)
    if not clean:
        run.warn(ScanWarning.ZAP_NOT_CLEANED)
    if not outcome.stopped:
        outcome.fail(ScanError.STOP_NOT_CONFIRMED)


async def _collect(run: Execution, outcome: _Outcome) -> None:
    started = monotonic()
    try:
        while True:
            try:
                return await collect(run, outcome.found)
            except ZapError as error:
                if not error.may_pass or monotonic() - started > PATIENCE_SECONDS:
                    raise
                run.asks_again("ZAP", error.message)
            # From the start: it only reads.
            outcome.found = Found()
            await run.show()
            await asyncio.sleep(POLL_SECONDS)
    except StopScanError as stop:
        outcome.fail(stop.error or ScanError.INTERNAL_ERROR)
    except ZapError:
        run.warn(ScanWarning.RESULTS_NOT_COLLECTED)
        if outcome.status is ScanStatus.COMPLETED:
            outcome.fail(ScanError.ZAP_ERROR)


async def _finish(resources: Resources, scan_id: UUID, outcome: _Outcome) -> None:
    """The status and the results appear together."""
    summary = outcome.summary.model_dump(mode="json")
    rules = outcome.attack_rules and [r.model_dump(mode="json") for r in outcome.attack_rules]
    results = {"summary": summary, "attack_rules": rules}
    async with resources.database.sessions.begin() as session:
        status, done = ScanStatus.CANCELLED, list[UUID]()
        if outcome.stopped:
            requested = Scan.status == ScanStatus.CANCEL_REQUESTED
            done = await move(session, status, Scan.id == scan_id, requested, **results)
        if not done:
            status = outcome.status
            done = await move(session, status, Scan.id == scan_id, **results, error=outcome.error)
        if done:
            await outcome.found.store(session, scan_id)
            await evidence.store(session, outcome.exchanges)
    logger.info(
        "Scan finished",
        event_type="scan.finished",
        scan_id=str(scan_id),
        # False: it was purged, or taken for lost.
        stored=bool(done),
        status=status.value,
        error=outcome.error.value if outcome.error and status is not ScanStatus.CANCELLED else None,
        warnings=summary["warnings"],
    )
    if done:
        # Of its own: the results are already safe.
        async with resources.database.sessions.begin() as session:
            await link_results(session, scan_id)
        await analyse_findings(resources, scan_id)
