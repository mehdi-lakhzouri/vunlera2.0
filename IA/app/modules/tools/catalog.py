"""The tools. They only read what the findings and the scans already expose.

None returns a verdict. Only those of `EVIDENCE_READ` return what the application wrote: a request,
an answer, or what the scanner quoted from one.
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.integrations.zap.enums import ZapRisk
from app.modules.findings import evidence, queries
from app.modules.findings.enums import (
    EvidenceCompleteness,
    ExchangeKind,
    FindingReviewState,
    FindingTracking,
)
from app.modules.findings.schemas import EvidenceOut
from app.modules.knowledge import retrieval as knowledge
from app.modules.knowledge.schemas import KnowledgeFound, KnowledgeQuery
from app.modules.memory import retrieval
from app.modules.memory.schemas import MemoryList, MemoryQuery
from app.modules.scans.enums import ScanAlertConfidence, ScanPreset, ScanStatus, ScanType
from app.modules.scans.exchanges import whole
from app.modules.scans.extracts import differences, encoded, extract, positions
from app.modules.scans.tables import Scan
from app.modules.tools.contracts import DataClassification, Tool, ToolModel, ToolPermission
from app.modules.tools.registry import ToolsRegistry

MAX_FINDINGS = 20
# Each may have two exchanges.
MAX_ALERTS = 5
MAX_OCCURRENCES = 10
# Of an extract, in characters. All the headers that are stored: only then is one missing.
_HEAD = 8_000
_BODY = 4_000
_DETAILS = 1_000


class NoInput(ToolModel):
    pass


class SeverityCounts(ToolModel):
    high: int
    medium: int
    low: int
    informational: int


class ProjectOverview(ToolModel):
    targets_scanned: int
    scans: int = Field(description="That ended, whatever their status.")
    findings: int
    severities: SeverityCounts = Field(description="Of the scanner. Nobody confirmed them.")
    recurring: int = Field(description="Seen by several scans.")


async def _overview(session: AsyncSession, project_id: UUID, _: NoInput) -> ProjectOverview:
    scans, targets = (
        await session.execute(
            select(func.count(), func.count(Scan.target_id.distinct())).where(
                Scan.project_id == project_id, Scan.finished_at.is_not(None)
            )
        )
    ).one()
    found = await queries.project_stats(session, project_id)
    return ProjectOverview(
        targets_scanned=targets,
        scans=scans,
        findings=found.total,
        severities=SeverityCounts.model_validate(found.severities),
        recurring=found.recurring,
    )


class FindingListIn(ToolModel):
    severities: Annotated[list[ZapRisk], Field(max_length=len(ZapRisk))] = Field(
        default_factory=list[ZapRisk], description="One of them. Empty: any."
    )
    limit: Annotated[int, Field(ge=1, le=MAX_FINDINGS)] = MAX_FINDINGS


class FindingSummary(ToolModel):
    id: UUID
    title: str
    severity: ZapRisk = Field(description="Of the scanner.")
    confidence: ScanAlertConfidence = Field(description="Of the scanner. It is not a verdict.")
    cwe_id: int | None
    url: str = Field(description="Without the values of its query.")
    last_seen_at: datetime


class FindingList(ToolModel):
    items: Annotated[list[FindingSummary], Field(max_length=MAX_FINDINGS)]
    total: int


async def _list(session: AsyncSession, project_id: UUID, arguments: FindingListIn) -> FindingList:
    page = await queries.project_findings(
        session, project_id, arguments.severities, arguments.limit
    )
    return FindingList.model_validate(page)


class FindingRef(ToolModel):
    finding_id: UUID


class FindingDetail(FindingSummary):
    plugin_id: int = Field(description="Of the rule.")
    alert_ref: str = Field(description="Of the rule, such as 10038-1.")
    method: str | None
    param: str | None = Field(description="Its name.")
    first_seen_at: datetime
    review_state: FindingReviewState = Field(description="What a person decided.")
    tracking: FindingTracking
    occurrence_count: int
    remediation: str | None = Field(description="Of the rule. Null: it has no documentation.")


async def _get(session: AsyncSession, project_id: UUID, arguments: FindingRef) -> FindingDetail:
    found = await queries.project_finding(session, project_id, arguments.finding_id)
    return FindingDetail.model_validate(found)


class ExchangeMetadata(ToolModel):
    kind: ExchangeKind
    status_code: int | None = Field(description="Null: nothing answered.")
    response_length: int = Field(description="Of the whole body, in characters.")
    truncated: bool
    sha256: str = Field(description="Of what is kept.")
    intact: bool = Field(description="False: what is stored is not what was collected.")


class EvidenceMetadata(ToolModel):
    seen_at: datetime
    completeness: EvidenceCompleteness = Field(description="Of the evidence, not of the proof.")
    exchanges: Annotated[list[ExchangeMetadata], Field(max_length=len(ExchangeKind))]


class EvidenceList(ToolModel):
    items: Annotated[list[EvidenceMetadata], Field(max_length=MAX_ALERTS)]
    total: int = Field(description="Zero does not make the finding a false positive.")


async def _evidence(session: AsyncSession, project_id: UUID, arguments: FindingRef) -> EvidenceList:
    # It reads the messages too, to check their fingerprint. They stop here: the output has no
    # field for them.
    page = await evidence.search(session, project_id, arguments.finding_id, 1, MAX_ALERTS)
    return EvidenceList.model_validate(page)


class OccurrenceScan(ToolModel):
    type: ScanType
    preset: ScanPreset
    status: ScanStatus = Field(description="An unfinished scan did not look at everything.")
    partial: bool
    imported: bool = Field(description="From the report of another ZAP.")
    signed_in: bool


class Occurrence(ToolModel):
    seen_at: datetime
    url: str
    method: str
    param: str | None
    severity: ZapRisk = Field(description="Of the scanner.")
    confidence: ScanAlertConfidence = Field(description="Of the scanner. It is not a verdict.")
    scan: OccurrenceScan


class OccurrenceList(ToolModel):
    items: Annotated[list[Occurrence], Field(max_length=MAX_OCCURRENCES)]
    total: int


async def _occurrences(
    session: AsyncSession, project_id: UUID, arguments: FindingRef
) -> OccurrenceList:
    page = await queries.occurrences(session, project_id, arguments.finding_id, 1, MAX_OCCURRENCES)
    ran = {
        scan.id: scan
        for scan in await session.execute(
            select(Scan.id, Scan.preset, Scan.auth_profile_id).where(
                Scan.id.in_({item.scan.id for item in page.items})
            )
        )
    }
    return OccurrenceList(
        items=[
            Occurrence(
                **item.model_dump(include=set(Occurrence.model_fields) - {"scan"}),
                scan=OccurrenceScan(
                    **item.scan.model_dump(exclude={"id", "name"}),
                    preset=ran[item.scan.id].preset,
                    signed_in=ran[item.scan.id].auth_profile_id is not None,
                ),
            )
            for item in page.items
        ],
        total=page.total,
    )


class RuleDocumentation(ToolModel):
    alert_ref: str
    title: str
    description: str | None = Field(description="Null: the catalog has no documentation.")
    remediation: str | None
    reference_urls: list[str]
    documentation_url: str | None


async def _rule(
    session: AsyncSession, project_id: UUID, arguments: FindingRef
) -> RuleDocumentation:
    found = await queries.project_finding(session, project_id, arguments.finding_id)
    return RuleDocumentation.model_validate(found)


class AlertEvidence(ToolModel):
    """Written by the scanner, which quotes the application."""

    alert_id: UUID
    seen_at: datetime
    url: str
    method: str
    param: str | None
    attack: str | None = Field(description="Null for a passive rule.")
    evidence: str | None = Field(description="What the scanner quoted. Null: nothing.")
    details: str | None
    details_cut: bool
    has_exchange: bool = Field(description="The request and the answer are kept.")


class AlertEvidenceList(ToolModel):
    items: Annotated[list[AlertEvidence], Field(max_length=MAX_ALERTS)]
    total: int = Field(description="Zero does not make the finding a false positive.")


async def _alerts(
    session: AsyncSession, project_id: UUID, arguments: FindingRef
) -> AlertEvidenceList:
    page = await evidence.search(session, project_id, arguments.finding_id, 1, MAX_ALERTS)
    own = set(AlertEvidence.model_fields) - {"details", "details_cut", "has_exchange"}
    return AlertEvidenceList(
        items=[
            AlertEvidence(
                **item.model_dump(include=own),
                details=item.details and item.details[:_DETAILS],
                details_cut=len(item.details or "") > _DETAILS,
                has_exchange=bool(item.exchanges),
            )
            for item in page.items
        ],
        total=page.total,
    )


class AlertRef(FindingRef):
    alert_id: UUID


class ExchangeExcerpt(ToolModel):
    kind: ExchangeKind
    request_head: str
    request_body: str | None
    status_code: int | None = Field(description="Null: nothing answered.")
    duration_ms: int | None = Field(description="Of the answer, in milliseconds.")
    response_head: str | None
    response_head_whole: bool = Field(description="False: a header may be missing here only.")
    response_body: str | None = Field(
        description="When it is long: its beginning, and what is around the quote, the attack and"
        " what the attack changed. Null: empty, or not a text."
    )
    response_body_whole: bool
    quote_in_response: bool = Field(
        description="It holds what the scanner quoted. False proves nothing: it may be cut."
    )
    attack_encoded: bool = Field(
        description="What was sent comes back as text only: each of its tags is encoded. False"
        " proves nothing."
    )
    intact: bool = Field(description="False: what is stored is not what was collected.")


class ExchangeExcerpts(ToolModel):
    alert_id: UUID
    url: str
    attack: str | None = Field(description="What was sent. Null for a passive rule.")
    quote: str | None = Field(description="Of the scanner. Null: nothing.")
    items: Annotated[list[ExchangeExcerpt], Field(min_length=1, max_length=len(ExchangeKind))]


async def _exchange(
    session: AsyncSession, project_id: UUID, arguments: AlertRef
) -> ExchangeExcerpts:
    finding_id, alert_id = arguments.finding_id, arguments.alert_id
    page = await evidence.search(session, project_id, finding_id, 1, 1, alert_id=alert_id)
    if not (page.items and page.items[0].exchanges):
        raise not_found("Exchange")
    alert = page.items[0]
    return ExchangeExcerpts(
        alert_id=alert_id,
        url=alert.url,
        attack=alert.attack,
        quote=alert.evidence,
        items=[
            ExchangeExcerpt(
                kind=one.kind,
                request_head=one.request_head[:_HEAD],
                request_body=_part(alert, one.request_body, other and other.request_body),
                status_code=one.status_code,
                duration_ms=one.duration_ms,
                response_head=one.response_head and one.response_head[:_HEAD],
                response_head_whole=whole(one.response_head or ""),
                response_body=_part(alert, one.response_body, other and other.response_body),
                response_body_whole=not one.truncated and len(one.response_body or "") <= _BODY,
                quote_in_response=any(
                    alert.evidence and part and alert.evidence in part
                    for part in (one.response_head, one.response_body)
                ),
                attack_encoded=not one.truncated
                and encoded(one.response_body or "", alert.attack) is not None,
                intact=one.intact,
            )
            for one in alert.exchanges
            for other in [next((e for e in alert.exchanges if e is not one), None)]
        ],
    )


def _part(alert: EvidenceOut, body: str | None, other: str | None) -> str | None:
    """`other`: of the other exchange of the alert."""
    if not body:
        return body
    shown = (alert.evidence, alert.attack, encoded(body, alert.attack))
    points = [*positions(body, shown), *differences(body, other)]
    return extract(body, points, _BODY)


PROJECT_OVERVIEW = Tool(
    name="project.overview",
    version=1,
    description="Counts the scans, the scanned targets and the findings of the project.",
    input=NoInput,
    output=ProjectOverview,
    run=_overview,
    permission=ToolPermission.PROJECT_READ,
    classification=DataClassification.INTERNAL,
    max_output_bytes=1_024,
)
FINDING_LIST = Tool(
    name="finding.list",
    version=1,
    description="Lists the most serious findings of the project, without their evidence.",
    input=FindingListIn,
    output=FindingList,
    run=_list,
    permission=ToolPermission.FINDINGS_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=32_768,
)
FINDING_GET = Tool(
    name="finding.get",
    version=2,
    description="Reads one finding of the project, with the remediation of its rule.",
    input=FindingRef,
    output=FindingDetail,
    run=_get,
    permission=ToolPermission.FINDINGS_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=16_384,
)
FINDING_EVIDENCE = Tool(
    name="finding.evidence",
    version=1,
    description="Tells which evidence a finding has, and whether it is intact. Never its content.",
    input=FindingRef,
    output=EvidenceList,
    run=_evidence,
    permission=ToolPermission.EVIDENCE_METADATA_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=8_192,
)
FINDING_OCCURRENCES = Tool(
    name="finding.occurrences",
    version=1,
    description="Lists where and when the scans saw a finding, and how each scan was set up.",
    input=FindingRef,
    output=OccurrenceList,
    run=_occurrences,
    permission=ToolPermission.FINDINGS_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=16_384,
)
FINDING_RULE = Tool(
    name="finding.rule",
    version=1,
    description="Reads the documentation of the ZAP rule that reported a finding.",
    input=FindingRef,
    output=RuleDocumentation,
    run=_rule,
    permission=ToolPermission.FINDINGS_READ,
    # Which rule it is says something about the project.
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=16_384,
)
EVIDENCE_ALERTS = Tool(
    name="evidence.alerts",
    version=1,
    description="Reads what the scanner quoted in the alerts of a finding, without its secrets.",
    input=FindingRef,
    output=AlertEvidenceList,
    run=_alerts,
    permission=ToolPermission.EVIDENCE_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=32_768,
)
EVIDENCE_EXCHANGE = Tool(
    name="evidence.exchange",
    version=3,
    description="Reads extracts of the stored request and answer of one alert of a finding.",
    input=AlertRef,
    output=ExchangeExcerpts,
    run=_exchange,
    permission=ToolPermission.EVIDENCE_READ,
    classification=DataClassification.CONFIDENTIAL,
    # JSON writes a letter that is not of ASCII in six bytes.
    max_output_bytes=262_144,
)
MEMORY_SEARCH = Tool(
    name="memory.search",
    version=1,
    description="Reads what earlier runs left about one finding, or about the project as a whole.",
    input=MemoryQuery,
    output=MemoryList,
    run=retrieval.search,
    permission=ToolPermission.MEMORY_READ,
    classification=DataClassification.CONFIDENTIAL,
    max_output_bytes=65_536,
)

KNOWLEDGE_SEARCH = Tool(
    name="knowledge.search",
    version=1,
    description="Finds extracts of OWASP, MITRE CWE and ZAP about a question or a weakness.",
    input=KnowledgeQuery,
    output=KnowledgeFound,
    run=knowledge.search,
    prepare=knowledge.prepare,
    sources=lambda found: [item.url for item in found.items],
    permission=ToolPermission.KNOWLEDGE_READ,
    # Public documents. The question is confidential: only a local model reads it.
    classification=DataClassification.INTERNAL,
    timeout_seconds=15,
    max_output_bytes=65_536,
)

REGISTRY = ToolsRegistry(
    (
        PROJECT_OVERVIEW,
        FINDING_LIST,
        FINDING_GET,
        FINDING_EVIDENCE,
        FINDING_OCCURRENCES,
        FINDING_RULE,
        EVIDENCE_ALERTS,
        EVIDENCE_EXCHANGE,
        MEMORY_SEARCH,
        KNOWLEDGE_SEARCH,
    )
)
