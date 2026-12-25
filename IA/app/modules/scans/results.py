"""Reads what a scan left: its resources and its alerts."""

from collections.abc import Iterable
from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import ConfigDict, Field
from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.responses import ApiModel, Record
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.tables import ZapRule
from app.modules.scans.enums import ScanAlertConfidence, ScanResourceSource
from app.modules.scans.tables import ScanAlert, ScanResource


class _PageQuery(ApiModel):
    # The target comes in the same query.
    model_config = ConfigDict(extra="ignore")

    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(default=None, max_length=200)


class ResourcesQuery(_PageQuery):
    source: ScanResourceSource | None = None


class AlertsQuery(_PageQuery):
    risk: ZapRisk | None = None
    confidence: ScanAlertConfidence | None = None
    plugin_id: int | None = Field(default=None, ge=0, le=2_147_483_647)


class ScanResourceOut(Record):
    id: UUID
    source: ScanResourceSource
    url: str = Field(description="Its secrets are masked.")
    method: str | None = Field(description="Null: found by a browser.")
    status_code: int | None


class ScanResourcePageOut(ApiModel):
    items: list[ScanResourceOut]
    total: int


class SiteNodeOut(ApiModel):
    name: str
    path: str = Field(description="To send back to list what is under it.")
    resources: int = Field(description="Under it, itself included.")
    has_children: bool


class ScanAlertOut(Record):
    id: UUID
    plugin_id: int
    alert_ref: str = Field(description="Of the catalog of rules, such as 10038-1.")
    name: str
    risk: ZapRisk = Field(description="As ZAP gave it.")
    confidence: ScanAlertConfidence = Field(description="As ZAP gave it.")
    cwe_id: int | None
    wasc_id: int | None
    url: str
    method: str
    param: str | None
    attack: str | None = Field(description="What an active rule sent. Null for a passive one.")
    evidence: str | None = Field(description="A short extract, whose secrets are masked.")
    details: str | None
    # From the catalog of rules
    description: str | None = Field(description="Null: the catalog has no documentation.")
    remediation: str | None
    reference_urls: list[str]
    documentation_url: str | None


class ScanAlertPageOut(ApiModel):
    items: list[ScanAlertOut]
    total: int


async def search_resources(
    session: AsyncSession, scan_id: UUID, query: ResourcesQuery
) -> ScanResourcePageOut:
    where: list[ColumnElement[bool]] = [ScanResource.scan_id == scan_id]
    if query.search and (words := query.search.strip()):
        where.append(ScanResource.url.icontains(words, autoescape=True))
    if query.source is not None:
        where.append(ScanResource.source == query.source)
    total = await session.scalar(select(func.count()).select_from(ScanResource).where(*where))
    page = await session.scalars(
        select(ScanResource)
        .where(*where)
        .order_by(ScanResource.url, ScanResource.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    items = [ScanResourceOut.model_validate(resource) for resource in page]
    return ScanResourcePageOut(items=items, total=total or 0)


ParentPath = Annotated[str | None, Field(max_length=700)]


def tree_level(urls: Iterable[str], parent: str | None) -> list[SiteNodeOut]:
    """The nodes right below `parent`, or the origins. A query is a part of its page."""
    prefix = "" if parent is None else f"{parent.rstrip('/')}/"
    counts: dict[str, int] = {}
    parents: set[str] = set()
    for url in urls:
        parts = urlsplit(url)
        address = f"{parts.scheme}://{parts.netloc}{parts.path}".rstrip("/")
        if not f"{address}/".startswith(prefix) or address == prefix.rstrip("/"):
            continue
        if parent is None:
            node, rest = f"{parts.scheme}://{parts.netloc}", parts.path.strip("/")
        else:
            name, _, rest = address[len(prefix) :].partition("/")
            node = f"{prefix}{name}"
        counts[node] = counts.get(node, 0) + 1
        if rest:
            parents.add(node)
    return [
        SiteNodeOut(
            name=node if parent is None else node[len(prefix) :],
            path=node,
            resources=count,
            has_children=node in parents,
        )
        for node, count in sorted(counts.items())
    ]


async def site_tree(session: AsyncSession, scan_id: UUID, parent: str | None) -> list[SiteNodeOut]:
    urls = select(ScanResource.url).where(ScanResource.scan_id == scan_id)
    if parent is not None:
        urls = urls.where(ScanResource.url.startswith(parent, autoescape=True))
    # A scan keeps a bounded number of them.
    return tree_level(await session.scalars(urls), parent)


async def search_alerts(
    session: AsyncSession, scan_id: UUID, query: AlertsQuery
) -> ScanAlertPageOut:
    where: list[ColumnElement[bool]] = [ScanAlert.scan_id == scan_id]
    if query.search and (words := query.search.strip()):
        where.append(
            or_(*(c.icontains(words, autoescape=True) for c in (ScanAlert.name, ScanAlert.url)))
        )
    if query.risk is not None:
        where.append(ScanAlert.risk == query.risk)
    if query.confidence is not None:
        where.append(ScanAlert.confidence == query.confidence)
    if query.plugin_id is not None:
        where.append(ScanAlert.plugin_id == query.plugin_id)
    total = await session.scalar(select(func.count()).select_from(ScanAlert).where(*where))
    page = await session.execute(
        select(ScanAlert, ZapRule)
        .outerjoin(ZapRule, ZapRule.alert_ref == ScanAlert.alert_ref)
        .where(*where)
        # The most serious first: the order of the type.
        .order_by(ScanAlert.risk, ScanAlert.name, ScanAlert.url, ScanAlert.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    items = [_describe(alert, rule) for alert, rule in page]
    return ScanAlertPageOut(items=items, total=total or 0)


def _describe(alert: ScanAlert, rule: ZapRule | None) -> ScanAlertOut:
    own = {name: getattr(alert, name) for name in ScanAlertOut.model_fields if hasattr(alert, name)}
    return ScanAlertOut.model_validate(
        own
        | {
            "description": rule and rule.description,
            "remediation": rule and rule.solution,
            "reference_urls": rule.reference_urls if rule else [],
            "documentation_url": rule and rule.documentation_url,
        }
    )
