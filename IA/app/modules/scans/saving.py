"""Puts what a scan found in PostgreSQL before ZAP forgets it.

ZAP is not cleaned while it has something left to tell. At the end of a scan, `save` does all
of it. When it cannot, or when the worker disappears, `Borrowed.unsaved` names the scan, and
the next scan, or the recovery, goes through `Rescue` first.
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from time import monotonic
from typing import Any
from uuid import UUID

from sqlalchemy import func, select

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.authentication import ZapAuthentication
from app.integrations.zap.borrowing import Unsaved
from app.integrations.zap.client import ZapClient, ZapError
from app.integrations.zap.instance import Lease, ZapLostError
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.signing import SigningError, open_account
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.findings import collecting
from app.modules.findings.linking import link_results
from app.modules.scans.checks import frozen_configuration
from app.modules.scans.collection import Found, collect, collect_alerts
from app.modules.scans.enums import ScanError, ScanWarning
from app.modules.scans.execution import PATIENCE_SECONDS, Execution, SignedIn, StopScanError
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.schemas import ScanAlertCounts, ScanSummary
from app.modules.scans.signed_in import SIGN_IN_SECONDS
from app.modules.scans.stages import POLL_SECONDS
from app.modules.scans.tables import Scan, ScanAlert
from app.modules.validation.automatic import analyse_findings

logger = get_logger(__name__)

type Read = Callable[[Execution, Found], Awaitable[None]]

# One collection at most, with the patience for the alerts.
LONGEST_SECONDS = PATIENCE_SECONDS + collecting.MAX_SECONDS + 60
# After the scan itself. Then ZAP is cleaned in spite of what it still has: the other scans
# wait for it.
_MAX_TRIES = 3


@dataclass(frozen=True, slots=True)
class Saved:
    # False: some results are still only in ZAP.
    complete: bool
    # Why some of them will be missing.
    error: ScanError | None = None


async def save(run: Execution, found: Found, read: Read = collect) -> Saved:
    """Everything that `read` finds in ZAP, then the exchanges of the alerts."""
    error = None
    try:
        await _gather(run, found, read)
    except StopScanError as stop:
        error = stop.error or ScanError.INTERNAL_ERROR
    except ZapError as failure:
        run.warn(ScanWarning.RESULTS_NOT_COLLECTED)
        error = ScanError.ZAP_ERROR
        if failure.may_pass:
            # No answer at all. The same question may be answered later.
            return Saved(complete=False, error=error)
    try:
        # A scan that was purged wants nothing any more.
        complete = not await _store(run, found) or await collecting.collect(run, found)
    except ZapLostError:
        raise
    except Exception as failure:
        logger.error(
            "The results are not stored yet",
            event_type="scan.results_not_stored",
            scan_id=str(run.scan_id),
            error_type=type(failure).__name__,
        )
        complete = False
    return Saved(complete, error)


async def _gather(run: Execution, found: Found, read: Read) -> None:
    started = monotonic()
    while True:
        try:
            return await read(run, found)
        except ZapError as error:
            if not error.may_pass or monotonic() - started > PATIENCE_SECONDS:
                raise
            run.asks_again("ZAP", error.message)
        # From the start: it only reads.
        found.clear()
        await run.show()
        await asyncio.sleep(POLL_SECONDS)


async def _store(run: Execution, found: Found) -> bool:
    """The alerts, which their exchanges refer to. False: the scan was purged."""
    async with run.resources.database.sessions.begin() as session:
        scan = select(Scan.id).where(Scan.id == run.scan_id)
        if await session.scalar(scan.with_for_update(read=True, key_share=True)) is None:
            return False
        await found.store(session, run.scan_id)
    found.stored = True
    return True


# After the scan


@dataclass(frozen=True, slots=True)
class Rescue:
    """Saves what an earlier scan left in ZAP. To call with the lock, once ZAP has stopped."""

    resources: Resources
    row: ZapSettings
    client: ZapClient
    zap: ZapSession
    lease: Lease
    # The scan that wants ZAP now, if there is one.
    waiting: Execution | None = None

    async def __call__(self, left: Unsaved) -> bool:
        """False: try again later, and leave ZAP as it is."""
        async with self.resources.database.sessions() as session:
            scan = await session.get(Scan, left.scan_id)
        if scan is None:
            # Purged: nobody wants its results.
            return True
        if scan.finished_at is None:
            # Its worker may still write its end, or was not missed yet.
            return False
        run = await self._reopen(scan, left)
        saved = Saved(complete=False)
        if run is not None and await self.zap.holds(run.own_name):
            saved = await save(run, Found(), collect_alerts)
            if not saved.complete and left.tries < _MAX_TRIES:
                return False
        await self._finish(scan.id, run.summary.warnings if run else [], saved)
        # The cleaning that comes next lasts almost as long as the lease.
        await self.lease.renew()
        return True

    async def _reopen(self, scan: Scan, left: Unsaved) -> Execution | None:
        """The same scan, to read its results. None when its secrets could not be masked."""
        configuration = frozen_configuration(scan)
        if configuration is None or scan.authorized_until is None:
            return None
        run = Execution(
            resources=self.resources,
            scan_id=scan.id,
            configuration=configuration,
            authorized_until=scan.authorized_until,
            row=self.row,
            client=self.client,
            zap=self.zap,
            lease=self.lease,
            perimeter=Perimeter(configuration.scope),
            only_finds_session=left.only_finds_session,
            waiting=self.waiting,
        )
        if (used := configuration.authentication) is None:
            return run
        async with self.resources.database.sessions() as session:
            profile = await session.get(AuthProfile, used.id)
        if profile is None or profile.revision != used.revision:
            # New credentials change the revision: those of the scan are gone.
            return None
        cipher = CredentialCipher(self.resources.settings.credential_encryption_key)
        try:
            account = open_account(profile, configuration.scope.allowed_origins, cipher)
        except SigningError:
            return None
        zap = ZapAuthentication(self.client, run.own_name, SIGN_IN_SECONDS)
        run.session = SignedIn(zap, account)
        return run

    async def _finish(self, scan_id: UUID, warnings: list[ScanWarning], saved: Saved) -> None:
        """What the end of the scan could not do without all of its results."""
        missing = not saved.complete or saved.error is not None
        if missing:
            warnings = [*warnings, ScanWarning.RESULTS_NOT_COLLECTED]
        async with self.resources.database.sessions.begin() as session:
            await link_results(session, scan_id)
            if scan := await session.get(Scan, scan_id, with_for_update=True):
                counted = await session.execute(
                    select(ScanAlert.risk, func.count())
                    .where(ScanAlert.scan_id == scan_id)
                    .group_by(ScanAlert.risk)
                )
                counts = {risk.value.lower(): count for risk, count in counted}
                summary = ScanSummary.model_validate(scan.summary or {})
                told: dict[str, Any] = {
                    "warnings": list(dict.fromkeys([*summary.warnings, *warnings]))
                }
                if counts:
                    told["alerts"] = ScanAlertCounts.model_validate(counts)
                scan.summary = summary.model_copy(update=told).model_dump(mode="json")
        tell = logger.error if missing else logger.info
        tell(
            "The results that a scan had left in ZAP were read",
            event_type="scan.results_rescued",
            scan_id=str(scan_id),
            complete=not missing,
        )
        await analyse_findings(self.resources, scan_id)
