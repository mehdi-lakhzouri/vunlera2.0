"""What the steps of a running scan share: its signs of life, its limits and its ZAP."""

from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from sqlalchemy import select, update

from app.core.resources import Resources
from app.integrations.zap.borrowing import Borrowed
from app.integrations.zap.client import ZapClient
from app.integrations.zap.instance import Lease, remember
from app.integrations.zap.session import CONTEXT_PREFIX, ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.scans.configuration import EffectiveConfiguration
from app.modules.scans.enums import ScanError, ScanStatus, ScanStep, ScanWarning
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.schemas import ScanSummary
from app.modules.scans.tables import Scan


class StopScanError(Exception):
    """The scan ends here. Without an error: somebody cancelled it."""

    def __init__(self, error: ScanError | None, status: ScanStatus = ScanStatus.FAILED) -> None:
        super().__init__(error)
        self.error = error
        self.status = status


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
    traditional_scan: str | None = None
    # Before that, ZAP only holds our own checks.
    explored: bool = False

    @property
    def context(self) -> str:
        return f"{CONTEXT_PREFIX}scan-{self.scan_id}"

    def warn(self, warning: ScanWarning) -> None:
        if warning not in self.summary.warnings:
            self.counted(warnings=[*self.summary.warnings, warning])

    def counted(self, **changes: object) -> None:
        self.summary = self.summary.model_copy(update=changes)

    async def borrow(self, borrowed: Borrowed) -> None:
        """Stored first: another worker may have to give it back."""
        await remember(self.resources, self.row, borrowed)
        self.borrowed = borrowed

    async def show(self, progress: int | None = None) -> ScanStatus | None:
        """A sign of life. None: the scan is over for everybody else, or erased."""
        await self.lease.renew()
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
