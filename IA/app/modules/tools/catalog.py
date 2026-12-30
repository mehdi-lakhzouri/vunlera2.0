"""The tools. They only read what the findings and the scans already expose.

None returns a verdict, a request, an answer, or what a scanner quoted from one.
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.zap.enums import ZapRisk
from app.modules.findings import evidence, queries
from app.modules.findings.enums import (
    EvidenceCompleteness,
    ExchangeKind,
    FindingReviewState,
    FindingTracking,
)
from app.modules.knowledge import retrieval as knowledge
from app.modules.knowledge.schemas import KnowledgeFound, KnowledgeQuery
from app.modules.memory import retrieval
from app.modules.memory.schemas import MemoryList, MemoryQuery
from app.modules.scans.enums import ScanAlertConfidence
from app.modules.scans.tables import Scan
from app.modules.tools.contracts import DataClassification, Tool, ToolModel, ToolPermission
from app.modules.tools.registry import ToolsRegistry

MAX_FINDINGS = 20
# Each may have two exchanges.
MAX_ALERTS = 5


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
    version=1,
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
        MEMORY_SEARCH,
        KNOWLEDGE_SEARCH,
    )
)
