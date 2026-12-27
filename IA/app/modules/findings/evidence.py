"""The requests and the answers behind the findings: what is kept, and how it is read.

They are read in the history of ZAP right before a scan erases it, or in a report. Nothing
is sent to the application, and nothing is replayed. A failure here never costs an alert.

What is kept was written by the application that was tested. Whoever reads it, a person or
a model, reads data: never instructions.
"""

import asyncio
import hashlib
import json
from collections import Counter, defaultdict
from collections.abc import Collection, Iterator
from dataclasses import asdict
from datetime import UTC
from time import monotonic
from typing import Any
from uuid import UUID

from sqlalchemy import func, insert, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.core.logging import get_logger
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.history import Exchange, exchange
from app.integrations.zap.instance import ZapLostError
from app.integrations.zap.passive import RaisedAlert
from app.modules.findings.enums import EvidenceCompleteness, ExchangeKind
from app.modules.findings.fingerprint import identify
from app.modules.findings.queries import HAS_EXCHANGE, SAYS_SOMETHING, occurrence_of
from app.modules.findings.schemas import EvidenceOut, EvidencePageOut, ExchangeOut
from app.modules.findings.tables import Finding, FindingEvidence, FindingOccurrence
from app.modules.scans.collection import Found
from app.modules.scans.exchanges import keep, requested_url
from app.modules.scans.execution import Execution
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.tables import Scan, ScanAlert

logger = get_logger(__name__)

# Of a finding in one scan. The others are the same thing on other pages.
_EXAMPLES = 3
# Of a scan: the most serious first.
_MAX_ALERTS = 1_000
# The application of the user waits for the end of the scan.
_MAX_SECONDS = 120
_SIGN_OF_LIFE_SECONDS = 5
# What the hash of an exchange covers, in this order: with its alert, so that it cannot pass
# for the evidence of another one. A new column needs a new hash of what is stored.
_SEALED = (
    "scan_alert_id",
    "kind",
    "request_head",
    "request_body",
    "status_code",
    "response_head",
    "response_body",
    "response_length",
    "truncated",
    "sent_at",
    "duration_ms",
)

type _Row = dict[str, Any]
type _Example = tuple[UUID, RaisedAlert]


def _examples(found: Found) -> list[_Example]:
    """Some alerts of each finding, among those whose message can be read."""
    seen, chosen = Counter[str](), defaultdict[ZapRisk, list[_Example]](list)
    for row, raised in zip(found.alerts, found.raised, strict=True):
        if raised.message_id is None and raised.exchange is None:
            continue
        fingerprint = identify(ScanAlert(**row)).fingerprint
        seen[fingerprint] += 1
        if seen[fingerprint] <= _EXAMPLES:
            chosen[row["risk"]].append((row["id"], raised))
    return [example for risk in ZapRisk for example in chosen[risk]][:_MAX_ALERTS]


def _seal(row: _Row) -> str:
    """Of what is kept, never of the original: a hash of it would help to guess its secrets.

    It tells an accident or a careless change. Whoever can write in the table can also
    write another hash.
    """
    sent_at = row["sent_at"]
    told = row | {
        "scan_alert_id": str(row["scan_alert_id"]),
        "sent_at": sent_at and sent_at.astimezone(UTC).isoformat(),
    }
    return hashlib.sha256(json.dumps([told[name] for name in _SEALED]).encode()).hexdigest()


def _row(
    example: _Example,
    kind: ExchangeKind,
    read: Exchange,
    perimeter: Perimeter,
    secrets: Collection[str] = (),
) -> Iterator[_Row]:
    """Nothing when it is out of the scope, or cannot be read: then it cannot be masked."""
    alert_id, raised = example
    try:
        url = requested_url(read)
        # A report may only have the path.
        if not perimeter.holds(raised.url if url.startswith("/") else url):
            return
        kept = keep(read, (raised.evidence, raised.attack), secrets)
    except Exception as error:
        # Its text may quote the message.
        logger.warning(
            "An exchange is not kept",
            event_type="findings.exchange_unreadable",
            error_type=type(error).__name__,
        )
        return
    row = asdict(kept) | {
        "scan_alert_id": alert_id,
        "kind": kind,
        "sent_at": read.sent_at,
        "duration_ms": read.duration_ms,
    }
    yield row | {"sha256": _seal(row)}


def from_report(found: Found, perimeter: Perimeter) -> list[_Row]:
    return [
        row
        for example in _examples(found)
        if example[1].exchange is not None
        for row in _row(example, ExchangeKind.OBSERVED, example[1].exchange, perimeter)
    ]


async def from_zap(run: Execution, found: Found) -> list[_Row]:
    """Keeps what could be read before ZAP stopped to answer, or before the time was over."""
    secrets = run.session.account.secrets if run.session else ()
    rows: list[_Row] = []
    started = shown = monotonic()
    try:
        async with asyncio.timeout(_MAX_SECONDS):
            for example in _examples(found):
                for kind, message_id in _messages(example[1]):
                    if monotonic() - shown > _SIGN_OF_LIFE_SECONDS:
                        await run.show()
                        shown = monotonic()
                    if read := await _read(run, message_id):
                        rows.extend(_row(example, kind, read, run.perimeter, secrets))
    except (ZapError, TimeoutError) as error:
        logger.warning(
            "Some exchanges were not read",
            event_type="findings.exchanges_missing",
            scan_id=str(run.scan_id),
            why=str(error) or "timeout",
        )
    except ZapLostError:
        raise
    except Exception as error:
        # ZAP must still be put back in order.
        logger.error(
            "The exchanges could not be read",
            event_type="findings.exchanges_error",
            scan_id=str(run.scan_id),
            error_type=type(error).__name__,
        )
    logger.info(
        "Exchanges read",
        event_type="findings.exchanges_read",
        scan_id=str(run.scan_id),
        exchanges=len(rows),
        seconds=round(monotonic() - started, 1),
    )
    return rows


def _messages(alert: RaisedAlert) -> Iterator[tuple[ExchangeKind, int]]:
    if alert.message_id is None:
        return
    yield ExchangeKind.OBSERVED, alert.message_id
    # A passive rule starts from what it observes.
    if alert.source_message_id not in (None, alert.message_id):
        yield ExchangeKind.ORIGINAL, alert.source_message_id


async def _read(run: Execution, message_id: int) -> Exchange | None:
    try:
        return await exchange(run.zap, message_id)
    except ZapError as error:
        # ZAP lost this one, or it is too large. Without any answer, the others wait too.
        if error.may_pass and not isinstance(error, ZapCallError):
            raise
        return None


async def store(session: AsyncSession, rows: list[_Row]) -> None:
    """In the transaction of the alerts, which go on without them after a failure."""
    if not rows:
        return
    try:
        async with session.begin_nested():
            await session.execute(insert(FindingEvidence), rows)
    except Exception as error:
        logger.error(
            "The exchanges were not stored",
            event_type="findings.exchanges_not_stored",
            error_type=type(error).__name__,
        )


async def search(
    session: AsyncSession,
    project_id: UUID,
    finding_id: UUID,
    page: int,
    limit: int,
    scan_id: UUID | None = None,
    alert_id: UUID | None = None,
) -> EvidencePageOut:
    """The alerts that prove something: those with their exchange first, then the newest."""
    found = await session.scalar(
        select(Finding.id).where(Finding.id == finding_id, Finding.project_id == project_id)
    )
    if found is None:
        raise not_found("Finding")
    alerts = (
        select(ScanAlert, Scan)
        .join(FindingOccurrence, FindingOccurrence.scan_alert_id == ScanAlert.id)
        .join(Scan, Scan.id == ScanAlert.scan_id)
        .where(FindingOccurrence.finding_id == finding_id, or_(HAS_EXCHANGE, SAYS_SOMETHING))
    )
    if scan_id is not None:
        alerts = alerts.where(Scan.id == scan_id)
    if alert_id is not None:
        alerts = alerts.where(ScanAlert.id == alert_id)
    total = await session.scalar(select(func.count()).select_from(alerts.subquery("alerts")))
    rows = list(
        await session.execute(
            alerts.order_by(
                HAS_EXCHANGE.desc(), Scan.finished_at.desc(), ScanAlert.url, ScanAlert.id
            )
            .offset((page - 1) * limit)
            .limit(limit)
        )
    )
    exchanges = defaultdict[UUID, list[ExchangeOut]](list)
    stored = await session.execute(
        select(*FindingEvidence.__table__.columns)
        .where(FindingEvidence.scan_alert_id.in_([alert.id for alert, _ in rows]))
        .order_by(FindingEvidence.kind)
    )
    for kept in stored.mappings():
        row = dict(kept) | {"intact": _seal(dict(kept)) == kept["sha256"]}
        exchanges[row.pop("scan_alert_id")].append(ExchangeOut.model_validate(row))
    return EvidencePageOut(
        items=[
            EvidenceOut(
                **occurrence_of(alert, scan).model_dump(),
                completeness=EvidenceCompleteness.COMPLETE
                if exchanges[alert.id]
                else EvidenceCompleteness.PARTIAL,
                attack=alert.attack,
                evidence=alert.evidence,
                details=alert.details,
                exchanges=exchanges[alert.id],
            )
            for alert, scan in rows
        ],
        total=total or 0,
    )
