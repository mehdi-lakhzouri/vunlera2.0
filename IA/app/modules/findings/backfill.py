"""Attaches the alerts that have no finding yet: those stored before the findings existed,
and those of a scan whose findings could not be updated.

    python -m app.modules.findings.backfill            # counts, and writes nothing
    python -m app.modules.findings.backfill --apply

The alerts are only read. Each scan is one transaction, the oldest first: a command that
stops halfway, or runs twice, loses and duplicates nothing.
"""

import argparse
import asyncio
import sys
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import ConfigurationError, load_settings
from app.core.database import Database
from app.core.logging import configure_logging, get_logger
from app.modules.findings.fingerprint import identify
from app.modules.findings.linking import link_scan, not_linked
from app.modules.findings.tables import Finding
from app.modules.scans.tables import Scan, ScanAlert

logger = get_logger(__name__)


@dataclass(slots=True)
class Summary:
    scans: int = 0
    findings: int = 0
    occurrences: int = 0
    failed: int = 0


async def _waiting(session: AsyncSession) -> list[tuple[UUID, UUID]]:
    """The scans to read, with their targets."""
    alerts = select(ScanAlert.id).where(ScanAlert.scan_id == Scan.id, not_linked())
    rows = await session.execute(
        select(Scan.id, Scan.target_id)
        .where(Scan.finished_at.is_not(None), alerts.exists())
        .order_by(Scan.finished_at, Scan.id)
    )
    return [(scan_id, target_id) for scan_id, target_id in rows]


async def preview(database: Database) -> Summary:
    summary = Summary()
    async with database.sessions.begin() as session:
        await session.execute(text("SET TRANSACTION READ ONLY"))
        known = {
            (target_id, fingerprint)
            for target_id, fingerprint in await session.execute(
                select(Finding.target_id, Finding.fingerprint)
            )
        }
        before = len(known)
        for scan_id, target_id in await _waiting(session):
            alerts = await session.scalars(
                select(ScanAlert).where(ScanAlert.scan_id == scan_id, not_linked())
            )
            found = [(target_id, identify(alert).fingerprint) for alert in alerts]
            known.update(found)
            summary.scans += 1
            summary.occurrences += len(found)
        summary.findings = len(known) - before
    return summary


async def apply(database: Database) -> Summary:
    summary = Summary()
    async with database.sessions.begin() as session:
        waiting = await _waiting(session)
    for scan_id, _ in waiting:
        try:
            async with database.sessions.begin() as session:
                linked = await link_scan(session, scan_id)
        except DBAPIError as error:
            # The other scans do not depend on it, and it can be tried again.
            logger.error(
                "Scan skipped",
                event_type="findings.not_linked",
                scan_id=str(scan_id),
                error_type=type(error).__name__,
            )
            summary.failed += 1
            continue
        summary.scans += 1
        summary.findings += linked.created
        summary.occurrences += linked.occurrences
    return summary


async def _run(*, write: bool) -> Summary:
    settings = load_settings()
    configure_logging(settings)
    database = Database(settings)
    try:
        return await (apply(database) if write else preview(database))
    finally:
        await database.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Attach the stored alerts to findings.")
    parser.add_argument("--apply", action="store_true", help="write. Without it, only count")
    write: bool = parser.parse_args().apply
    try:
        summary = asyncio.run(_run(write=write))
    except ConfigurationError as error:
        sys.exit(str(error))
    except (OSError, DBAPIError) as error:
        sys.exit(f"The database refused: {type(error).__name__}. Are the migrations applied?")
    print("Written." if write else "Dry run: nothing was written. Add --apply to write.")
    print(f"  Scans read           {summary.scans}")
    print(f"  Findings created     {summary.findings}")
    print(f"  Alerts attached      {summary.occurrences}")
    if summary.failed:
        sys.exit(f"  Scans that failed    {summary.failed}: run the command again.")


if __name__ == "__main__":
    main()
