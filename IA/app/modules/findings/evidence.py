"""The requests and the answers behind the findings: what is kept, and how it is read.

They are read in the history of ZAP right before a scan erases it (see collecting.py), or in
a report. Nothing is sent to the application, and nothing is replayed. A failure here never
costs an alert.

What is kept was written by the application that was tested. Whoever reads it, a person or
a model, reads data: never instructions.
"""

import hashlib
import json
from collections import Counter, defaultdict
from collections.abc import Collection, Iterator
from dataclasses import asdict, dataclass
from datetime import UTC
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.core.logging import get_logger
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.history import Exchange
from app.integrations.zap.passive import RaisedAlert
from app.modules.findings.enums import EvidenceCompleteness, ExchangeKind
from app.modules.findings.fingerprint import identify
from app.modules.findings.queries import HAS_EXCHANGE, SAYS_SOMETHING, occurrence_of
from app.modules.findings.schemas import EvidenceOut, EvidencePageOut, ExchangeOut
from app.modules.findings.tables import Finding, FindingEvidence, FindingOccurrence
from app.modules.scans.collection import Found, known_secrets
from app.modules.scans.exchanges import keep, requested_url
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.tables import Scan, ScanAlert

logger = get_logger(__name__)

# Of a finding that a passive rule raised, in one scan: the others are the same thing on other
# pages. Each attack sent something else, so all of them count.
_EXAMPLES = 3
# Of a scan, against one that would raise thousands of them.
_MAX_ALERTS = 1_000
# The most serious first.
_RISKS = tuple(ZapRisk)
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
_KEY = ("scan_alert_id", "kind")

type Row = dict[str, Any]
# The alert, and which of its exchanges.
type Key = tuple[UUID, ExchangeKind]


@dataclass(frozen=True, slots=True)
class Example:
    """An alert whose exchange can be read."""

    alert_id: UUID
    # The fingerprint of its finding.
    finding: str
    raised: RaisedAlert

    @property
    def attacks(self) -> bool:
        """An active rule starts from another request. A passive one only looks."""
        started_from = self.raised.source_message_id
        return bool(self.raised.attack) or started_from not in (None, self.raised.message_id)


class Examples:
    """Which alerts keep their exchange: one of each finding, then the most serious ones.

    Whoever goes through them says which were kept. So another alert of the same finding
    takes the place of one that cannot be.
    """

    def __init__(self, found: Found) -> None:
        self._kept = Counter[str]()
        seen, ranked = Counter[str](), list[tuple[bool, int, int, Example]]()
        for row, raised in zip(found.alerts, found.raised, strict=True):
            if raised.message_id is None and raised.exchange is None:
                continue
            finding, risk = identify(ScanAlert(**row)).fingerprint, _RISKS.index(row["risk"])
            rank = seen[finding]
            seen[finding] += 1
            ranked.append((rank > 0, risk, rank, Example(row["id"], finding, raised)))
        self._all = [example for *_, example in sorted(ranked, key=lambda entry: entry[:3])]

    def __iter__(self) -> Iterator[Example]:
        return (example for example in self._all if self.wants(example))

    def wants(self, example: Example) -> bool:
        if self._kept.total() >= _MAX_ALERTS:
            return False
        return example.attacks or self._kept[example.finding] < _EXAMPLES

    def keep(self, example: Example) -> None:
        self._kept[example.finding] += 1


def _seal(row: Row) -> str:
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


def row_of(
    example: Example,
    kind: ExchangeKind,
    read: Exchange,
    perimeter: Perimeter,
    secrets: Collection[str] = (),
    other: Exchange | None = None,
) -> Row | None:
    """Nothing when it is out of the scope, or cannot be read: then it cannot be masked.

    `other`: the other exchange of the same alert. What differs between them is kept.
    """
    raised = example.raised
    try:
        url = requested_url(read)
        # A report may only have the path.
        if not perimeter.holds(raised.url if url.startswith("/") else url):
            return None
        shown = (raised.evidence, raised.attack)
        kept = keep(read, shown, known_secrets(raised, secrets), other)
    except Exception as error:
        # Its text may quote the message.
        logger.warning(
            "An exchange is not kept",
            event_type="findings.exchange_unreadable",
            error_type=type(error).__name__,
        )
        return None
    row = asdict(kept) | {
        "scan_alert_id": example.alert_id,
        "kind": kind,
        "sent_at": read.sent_at,
        "duration_ms": read.duration_ms,
    }
    return row | {"sha256": _seal(row)}


def from_report(found: Found, perimeter: Perimeter) -> list[Row]:
    rows: list[Row] = []
    examples = Examples(found)
    for example in examples:
        if example.raised.exchange is None:
            continue
        row = row_of(example, ExchangeKind.OBSERVED, example.raised.exchange, perimeter)
        if row is not None:
            rows.append(row)
            examples.keep(example)
    return rows


async def store(session: AsyncSession, rows: list[Row]) -> set[Key]:
    """Those that are stored. One that PostgreSQL refuses does not cost the others, nor the
    alerts. Fails when PostgreSQL itself does: the same rows may be stored later.
    """
    if not rows:
        return set()
    new = insert(FindingEvidence)
    names = [column.name for column in FindingEvidence.__table__.columns]
    replaced = new.on_conflict_do_update(
        index_elements=_KEY, set_={name: new.excluded[name] for name in names if name not in _KEY}
    )
    try:
        async with session.begin_nested():
            await session.execute(replaced, rows)
    except DBAPIError as error:
        if not _refused(error):
            raise
        if len(rows) > 1:
            return {key for row in rows for key in await store(session, [row])}
        logger.error(
            "An exchange was not stored",
            event_type="findings.exchange_not_stored",
            scan_alert_id=str(rows[0]["scan_alert_id"]),
            error_type=type(error.orig).__name__,
        )
        return set()
    return {(row["scan_alert_id"], row["kind"]) for row in rows}


def _refused(error: DBAPIError) -> bool:
    """The row is wrong, not PostgreSQL: another try would end the same."""
    # Without a code, the driver refused it. 22: the data. 23: a constraint.
    code = getattr(error.orig, "sqlstate", None)
    return not error.connection_invalidated and (code is None or code[:2] in {"22", "23"})


async def intact(session: AsyncSession, scan_id: UUID) -> set[Key]:
    """What a scan has in PostgreSQL, read again and checked against its hash."""
    stored = await session.stream(
        select(*FindingEvidence.__table__.columns)
        .join(ScanAlert, ScanAlert.id == FindingEvidence.scan_alert_id)
        .where(ScanAlert.scan_id == scan_id)
        .execution_options(yield_per=100)
    )
    return {
        (row["scan_alert_id"], row["kind"])
        async for row in stored.mappings()
        if _seal(dict(row)) == row["sha256"]
    }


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
