"""What the steps of a running scan share: its signs of life, its limits and its ZAP."""

from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from sqlalchemy import select, update

from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.authentication import ZapAuthentication
from app.integrations.zap.borrowing import Borrowed
from app.integrations.zap.client import ZapClient
from app.integrations.zap.instance import Lease, remember
from app.integrations.zap.session import Visitor, ZapSession, scan_name
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.signing import Account
from app.modules.scans.configuration import EffectiveConfiguration
from app.modules.scans.enums import ScanError, ScanStatus, ScanStep, ScanWarning
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.schemas import ScanAttackRule, ScanSummary
from app.modules.scans.tables import Scan

logger = get_logger(__name__)

# How long a scan waits for a ZAP or an application that is too busy to answer.
PATIENCE_SECONDS = 150


class StopScanError(Exception):
    """The scan ends here. Without an error: somebody cancelled it."""

    def __init__(self, error: ScanError | None, status: ScanStatus = ScanStatus.FAILED) -> None:
        super().__init__(error)
        self.error = error
        self.status = status


@dataclass(slots=True)
class SignedIn:
    """The user of the scan in the application: see signed_in.py."""

    zap: ZapAuthentication
    account: Account
    sign_ins: int = 0
    # The user of ZAP has a session. Its browsers open their own.
    opened: bool = False
    # Of the monotonic clock.
    checked_at: float = 0


@dataclass(slots=True)
class Execution:
    resources: Resources
    scan_id: UUID
    configuration: EffectiveConfiguration
    authorized_until: datetime
    row: ZapSettings
    client: ZapClient
    zap: ZapSession
    lease: Lease
    perimeter: Perimeter
    summary: ScanSummary = field(default_factory=ScanSummary)
    step: ScanStep = ScanStep.PREPARING
    # Set once ZAP has to be put back in order.
    borrowed: Borrowed | None = None
    # None: anonymous.
    session: SignedIn | None = None
    # Who the spiders and the attacks are, once the context is open.
    visitor: Visitor | None = None
    traditional_scan: str | None = None
    # It has no number: ZAP keeps the results of the last one.
    ajax_started: bool = False
    # What ZAP gets of the description of an API, once it was read.
    api_parts: list[str] | None = None
    # ZAP calls an API, and nothing can stop it.
    importing: bool = False
    # The addresses that it added.
    imported: list[str] | None = None
    # The passive rule that finds the session runs for that alone: nobody asked for its alerts.
    only_finds_session: bool = False
    # The site tree when the browsers stopped: an attack adds its own addresses to it.
    browsed: list[str] | None = None
    # As ZAP told them last. None: nothing was attacked.
    attack_rules: list[ScanAttackRule] | None = None
    # The scan that waits until what this one left in ZAP is saved. Both give signs of life.
    waiting: "Execution | None" = None

    @property
    def explored(self) -> bool:
        """Before that, ZAP only holds our own checks."""
        return self.borrowed is not None and self.borrowed.unsaved is not None

    @property
    def secrets(self) -> list[str]:
        """Of the account that is signed in: nothing that is kept may hold them."""
        return self.session.account.secrets if self.session else []

    @property
    def own_name(self) -> str:
        """Of the context, and of everything else that the scan creates in ZAP."""
        return scan_name(self.scan_id)

    @property
    def add_ons(self) -> set[str]:
        """Of ZAP, says its last check."""
        return {add_on["id"] for add_on in self.row.add_ons or []}

    def warn(self, warning: ScanWarning) -> None:
        if warning not in self.summary.warnings:
            self.counted(warnings=[*self.summary.warnings, warning])

    def asks_again(self, what: str, why: str) -> None:
        """The user sees how often, the log says why."""
        self.counted(retries=self.summary.retries + 1)
        logger.warning(
            "No answer: asking again",
            event_type="scan.retry",
            scan_id=str(self.scan_id),
            step=self.step.value,
            what=what,
            why=why,
        )

    def counted(self, **changes: object) -> None:
        self.summary = self.summary.model_copy(update=changes)

    async def borrow(self, borrowed: Borrowed) -> None:
        """Stored first: another worker may have to give it back."""
        await remember(self.resources, self.row, borrowed)
        self.borrowed = borrowed

    async def show(self, progress: int | None = None) -> ScanStatus | None:
        """A sign of life. None: the scan is over for everybody else, or erased."""
        await self.lease.renew()
        if self.waiting is not None:
            await self.waiting.show()
        async with self.resources.database.sessions.begin() as session:
            return await session.scalar(
                update(Scan)
                .where(
                    Scan.id == self.scan_id,
                    Scan.status.in_((ScanStatus.RUNNING, ScanStatus.CANCEL_REQUESTED)),
                )
                .values(
                    step=self.step,
                    progress=progress,
                    summary=self.summary.model_dump(mode="json"),
                    heartbeat_at=utc_now(),
                )
                .returning(Scan.status)
            )

    async def go_on(self, progress: int | None = None) -> None:
        """Between two calls to ZAP: may the scan continue?"""
        if await self.show(progress) is not ScanStatus.RUNNING:
            raise StopScanError(None)
        if utc_now() >= self.authorized_until:
            raise StopScanError(ScanError.AUTHORIZATION_EXPIRED)
        async with self.resources.database.sessions() as session:
            enabled = await session.scalar(select(ZapSettings.enabled))
        if not enabled:
            raise StopScanError(ScanError.NOT_ALLOWED)

    async def enter(self, step: ScanStep) -> None:
        self.step = step
        await self.go_on()
