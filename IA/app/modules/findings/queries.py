"""Reads the findings. What can be counted is counted here, and stored nowhere."""

from collections import Counter
from collections.abc import Iterator
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, Row, Subquery, exists, func, not_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.tables import ZapRule
from app.modules.findings.enums import EvidenceAvailability, FindingTracking
from app.modules.findings.schemas import (
    FindingConfidenceCounts,
    FindingDetailOut,
    FindingFilters,
    FindingOut,
    FindingPageOut,
    FindingRowOut,
    FindingRowPageOut,
    FindingsSearchIn,
    FindingStatsOut,
    OccurrenceOut,
    OccurrencePageOut,
    OccurrenceScanOut,
)
from app.modules.findings.tables import Finding, FindingEvidence, FindingOccurrence
from app.modules.scans.schemas import ScanAlertCounts
from app.modules.scans.tables import Scan, ScanAlert
from app.modules.validation import overview

_SORTS: dict[str, Any] = {
    "severity": Finding.severity,
    "title": Finding.title,
    "firstSeenAt": Finding.first_seen_at,
    "lastSeenAt": Finding.last_seen_at,
}

# Of an alert: its exchange is kept, or at least the scanner wrote something in it.
HAS_EXCHANGE = exists().where(FindingEvidence.scan_alert_id == ScanAlert.id)
SAYS_SOMETHING = or_(
    *(column.is_not(None) for column in (ScanAlert.evidence, ScanAlert.attack, ScanAlert.details))
)


def _with_alert(condition: ColumnElement[bool]) -> ColumnElement[bool]:
    """The findings that have such an alert."""
    return Finding.id.in_(
        select(FindingOccurrence.finding_id)
        .join(ScanAlert, ScanAlert.id == FindingOccurrence.scan_alert_id)
        .where(condition)
    )


def _available(evidence: EvidenceAvailability) -> ColumnElement[bool]:
    complete, partial = _with_alert(HAS_EXCHANGE), _with_alert(SAYS_SOMETHING)
    match evidence:
        case EvidenceAvailability.COMPLETE:
            return complete
        case EvidenceAvailability.PARTIAL:
            return not_(complete) & partial
        case EvidenceAvailability.NONE:
            return not_(complete) & not_(partial)


def _tracked(tracking: FindingTracking) -> ColumnElement[bool]:
    recurring = Finding.id.in_(
        select(FindingOccurrence.finding_id)
        .join(ScanAlert, ScanAlert.id == FindingOccurrence.scan_alert_id)
        .group_by(FindingOccurrence.finding_id)
        .having(func.count(ScanAlert.scan_id.distinct()) > 1)
    )
    return recurring if tracking is FindingTracking.RECURRING else not_(recurring)


def _matching(filters: FindingFilters) -> list[ColumnElement[bool]]:
    where: list[ColumnElement[bool]] = [Finding.target_id.in_(filters.target_ids)]
    if filters.ids:
        where.append(Finding.id.in_(filters.ids))
    if filters.scan_id is not None:
        where.append(_with_alert(ScanAlert.scan_id == filters.scan_id))
    if filters.search and (words := filters.search.strip()):
        columns = (Finding.title, Finding.url, Finding.param)
        where.append(or_(*(column.icontains(words, autoescape=True) for column in columns)))
    if filters.source is not None:
        where.append(Finding.source == filters.source)
    if filters.severities:
        where.append(Finding.severity.in_(filters.severities))
    if filters.confidences:
        where.append(Finding.confidence.in_(filters.confidences))
    if filters.cwe_id is not None:
        where.append(Finding.cwe_id == filters.cwe_id)
    if filters.tracking is not None:
        where.append(_tracked(filters.tracking))
    if filters.evidence is not None:
        where.append(_available(filters.evidence))
    return [*where, *_judged(filters), *_seen(filters)]


def _judged(filters: FindingFilters) -> Iterator[ColumnElement[bool]]:
    if filters.ai_verdict is not None:
        yield overview.proposed(filters.ai_verdict)
    if filters.analysis_state is not None:
        yield overview.is_in(filters.analysis_state)


def _seen(filters: FindingFilters) -> Iterator[ColumnElement[bool]]:
    if filters.first_seen_from is not None:
        yield Finding.first_seen_at >= filters.first_seen_from
    if filters.first_seen_to is not None:
        yield Finding.first_seen_at <= filters.first_seen_to
    if filters.last_seen_from is not None:
        yield Finding.last_seen_at >= filters.last_seen_from
    if filters.last_seen_to is not None:
        yield Finding.last_seen_at <= filters.last_seen_to


def _counts(*where: ColumnElement[bool]) -> Subquery:
    """Of the findings that `where` selects."""
    return (
        select(
            FindingOccurrence.finding_id,
            func.count().label("occurrences"),
            func.count(ScanAlert.scan_id.distinct()).label("scans"),
            func.count(ScanAlert.url.distinct()).label("resources"),
        )
        .join(ScanAlert, ScanAlert.id == FindingOccurrence.scan_alert_id)
        .join(Finding, Finding.id == FindingOccurrence.finding_id)
        .where(*where)
        .group_by(FindingOccurrence.finding_id)
        .subquery()
    )


async def search(session: AsyncSession, query: FindingsSearchIn) -> FindingRowPageOut:
    column = _SORTS[query.sort_by]
    # The type lists the most serious first.
    downwards = (query.sort_order == "desc") is not (query.sort_by == "severity")
    order = column.desc() if downwards else column.asc()
    page = await _page(session, _matching(query), order, query.page, query.limit)
    analyses = await overview.of(session, [item.id for item in page.items])
    items = [
        FindingRowOut(**item.model_dump(), **analyses[item.id])
        for item in page.items
        # Deleted since the page was read.
        if item.id in analyses
    ]
    return FindingRowPageOut(items=items, total=page.total)


async def project_findings(
    session: AsyncSession, project_id: UUID, severities: list[ZapRisk], limit: int
) -> FindingPageOut:
    """The most serious first."""
    where = [Finding.project_id == project_id]
    if severities:
        where.append(Finding.severity.in_(severities))
    return await _page(session, where, Finding.severity.asc(), 1, limit)


async def _page(
    session: AsyncSession,
    where: list[ColumnElement[bool]],
    order: ColumnElement[Any],
    number: int,
    limit: int,
) -> FindingPageOut:
    total = await session.scalar(select(func.count()).select_from(Finding).where(*where))
    page = list(
        await session.scalars(
            select(Finding)
            .where(*where)
            .order_by(
                order,
                Finding.last_seen_at.desc(),
                Finding.title,
                Finding.id,
            )
            .offset((number - 1) * limit)
            .limit(limit)
        )
    )
    counts = _counts(Finding.id.in_([finding.id for finding in page]))
    counted = {row.finding_id: row for row in await session.execute(select(counts))}
    items = [_out(finding, counted[finding.id]) for finding in page if finding.id in counted]
    return FindingPageOut(items=items, total=total or 0)


async def stats(session: AsyncSession, filters: FindingFilters) -> FindingStatsOut:
    return await _stats(session, _matching(filters))


async def project_stats(session: AsyncSession, project_id: UUID) -> FindingStatsOut:
    return await _stats(session, [Finding.project_id == project_id])


async def _stats(session: AsyncSession, where: list[ColumnElement[bool]]) -> FindingStatsOut:
    counts = _counts(*where)
    recurring = counts.c.scans > 1
    rows = await session.execute(
        select(Finding.severity, Finding.confidence, recurring, func.count())
        .join(counts, counts.c.finding_id == Finding.id)
        .group_by(Finding.severity, Finding.confidence, recurring)
    )
    severities, confidences, seen_again = Counter[str](), Counter[str](), Counter[bool]()
    for severity, confidence, again, count in rows:
        severities[severity.lower()] += count
        confidences[confidence.lower()] += count
        seen_again[again] += count
    return FindingStatsOut(
        total=seen_again.total(),
        severities=ScanAlertCounts.model_validate(severities),
        confidences=FindingConfidenceCounts.model_validate(confidences),
        new=seen_again[False],
        recurring=seen_again[True],
    )


async def detail(session: AsyncSession, finding_id: UUID) -> FindingDetailOut:
    """Of any project: the caller has to check it."""
    return await _detail(session, Finding.id == finding_id)


async def project_finding(
    session: AsyncSession, project_id: UUID, finding_id: UUID
) -> FindingDetailOut:
    """The finding of another project is not found."""
    return await _detail(session, Finding.id == finding_id, Finding.project_id == project_id)


async def _detail(session: AsyncSession, *where: ColumnElement[bool]) -> FindingDetailOut:
    counts = _counts(*where)
    row = (
        await session.execute(
            select(Finding, ZapRule, counts)
            .join(counts, counts.c.finding_id == Finding.id)
            .outerjoin(ZapRule, ZapRule.alert_ref == Finding.alert_ref)
        )
    ).one_or_none()
    if row is None:
        raise not_found("Finding")
    rule: ZapRule | None = row.ZapRule
    return FindingDetailOut(
        **_out(row.Finding, row).model_dump(),
        description=rule and rule.description,
        remediation=rule and rule.solution,
        reference_urls=rule.reference_urls if rule else [],
        documentation_url=rule and rule.documentation_url,
    )


async def occurrences(
    session: AsyncSession, project_id: UUID, finding_id: UUID, page: int, limit: int
) -> OccurrencePageOut:
    """Newest first."""
    found = await session.scalar(
        select(Finding.id).where(Finding.id == finding_id, Finding.project_id == project_id)
    )
    if found is None:
        raise not_found("Finding")
    of_it = FindingOccurrence.finding_id == finding_id
    total = await session.scalar(select(func.count()).select_from(FindingOccurrence).where(of_it))
    rows = await session.execute(
        select(ScanAlert, Scan)
        .join(FindingOccurrence, FindingOccurrence.scan_alert_id == ScanAlert.id)
        .join(Scan, Scan.id == ScanAlert.scan_id)
        .where(of_it)
        .order_by(Scan.finished_at.desc(), ScanAlert.url, ScanAlert.id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    return OccurrencePageOut(
        items=[occurrence_of(alert, scan) for alert, scan in rows], total=total or 0
    )


def _out(finding: Finding, counts: Row[Any]) -> FindingOut:
    counted = {
        "occurrence_count": counts.occurrences,
        "scan_count": counts.scans,
        "resource_count": counts.resources,
        "tracking": FindingTracking.RECURRING if counts.scans > 1 else FindingTracking.NEW,
    }
    own = {name: getattr(finding, name) for name in FindingOut.model_fields if name not in counted}
    return FindingOut.model_validate(own | counted)


def occurrence_of(alert: ScanAlert, scan: Scan) -> OccurrenceOut:
    assert scan.finished_at is not None  # noqa: S101
    return OccurrenceOut(
        alert_id=alert.id,
        scan=OccurrenceScanOut(
            id=scan.id,
            name=scan.name,
            type=scan.type,
            status=scan.status,
            partial=(scan.summary or {}).get("partial", True),
            imported=scan.imported_at is not None,
        ),
        seen_at=scan.finished_at,
        title=alert.name,
        severity=alert.risk,
        confidence=alert.confidence,
        url=alert.url,
        method=alert.method,
        param=alert.param,
    )
