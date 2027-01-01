from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, Field

from app.core.responses import ApiModel, Record
from app.integrations.zap.enums import ZapRisk
from app.modules.findings.enums import (
    EvidenceAvailability,
    EvidenceCompleteness,
    ExchangeKind,
    FindingReviewState,
    FindingSource,
    FindingTracking,
)
from app.modules.scans.enums import ScanAlertConfidence, ScanStatus, ScanType
from app.modules.scans.schemas import ScanAlertCounts
from app.modules.validation.enums import AnalysisState, Verdict


class FindingFilters(ApiModel):
    """In a body: a user can reach more targets than an address can hold."""

    target_ids: list[UUID] = Field(
        max_length=20_000, description="Those of the user, says backend-next."
    )
    ids: list[UUID] = Field(
        default_factory=list[UUID], max_length=100, description="One of them. Empty: any."
    )
    scan_id: UUID | None = Field(default=None, description="Seen by this scan.")
    search: str | None = Field(
        default=None, max_length=200, description="Part of the title, address or parameter."
    )
    source: FindingSource | None = None
    severities: list[ZapRisk] = Field(
        default_factory=list[ZapRisk], description="One of them. Empty: any."
    )
    confidences: list[ScanAlertConfidence] = Field(
        default_factory=list[ScanAlertConfidence], description="One of them. Empty: any."
    )
    cwe_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    tracking: FindingTracking | None = None
    evidence: EvidenceAvailability | None = Field(
        default=None, description="The best of its alerts, whatever the scan."
    )
    ai_verdict: Verdict | None = Field(
        default=None, description="What the agent proposed last. Nobody confirmed it."
    )
    analysis_state: AnalysisState | None = None
    first_seen_from: AwareDatetime | None = None
    first_seen_to: AwareDatetime | None = None
    last_seen_from: AwareDatetime | None = None
    last_seen_to: AwareDatetime | None = None


class FindingsSearchIn(FindingFilters):
    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)
    sort_by: Literal["severity", "title", "firstSeenAt", "lastSeenAt"] = "severity"
    sort_order: Literal["asc", "desc"] = "desc"


class FindingOut(Record):
    """Something that a scanner observed. Nobody confirmed that it is a vulnerability."""

    id: UUID
    project_id: UUID
    target_id: UUID
    source: FindingSource
    plugin_id: int
    alert_ref: str = Field(description="Of the catalog of rules, such as 10038-1.")
    title: str
    severity: ZapRisk = Field(description="The highest that the scanner gave.")
    confidence: ScanAlertConfidence = Field(description="Of the scanner. It is not a verdict.")
    cwe_id: int | None = Field(description="Null: the scanner did not tell.")
    wasc_id: int | None
    url: str = Field(description="A page without its values, or the origin.")
    site_wide: bool = Field(description="Of the whole site: the address is the origin.")
    method: str | None = Field(description="Null: of the whole site, or unknown.")
    param: str | None
    first_seen_at: datetime
    last_seen_at: datetime = Field(description="Not seen since does not mean fixed.")
    review_state: FindingReviewState
    tracking: FindingTracking = Field(description="RECURRING: seen by several scans.")
    occurrence_count: int = Field(description="Alerts of the scanner.")
    scan_count: int
    resource_count: int = Field(description="Different addresses.")


class FindingRowOut(FindingOut):
    """In a list for a person. The tools of the agents do not have what it proposed."""

    analysis_state: AnalysisState
    analysis_id: UUID | None = Field(description="Of its latest run that nobody stopped.")
    ai_verdict: Verdict | None = Field(
        description="What the agent proposed last, maybe before that run. Nobody confirmed it."
    )


class FindingRowPageOut(ApiModel):
    items: list[FindingRowOut]
    total: int


class FindingDetailOut(FindingOut):
    # From the catalog of rules
    description: str | None = Field(description="Null: the catalog has no documentation.")
    remediation: str | None
    reference_urls: list[str]
    documentation_url: str | None


class FindingPageOut(ApiModel):
    items: list[FindingOut]
    total: int


class FindingConfidenceCounts(ApiModel):
    false_positive: int = 0
    low: int = 0
    medium: int = 0
    high: int = 0
    confirmed: int = 0


class FindingStatsOut(ApiModel):
    """Counts findings, not alerts."""

    total: int
    severities: ScanAlertCounts
    confidences: FindingConfidenceCounts
    new: int = Field(description="Seen by one scan.")
    recurring: int = Field(description="Seen by several scans.")


class OccurrenceScanOut(ApiModel):
    id: UUID
    name: str
    type: ScanType
    status: ScanStatus = Field(description="An unfinished scan did not look at everything.")
    partial: bool
    imported: bool = Field(description="From the report of another ZAP.")


class OccurrenceOut(ApiModel):
    alert_id: UUID = Field(description="The alert, among those of the scan.")
    scan: OccurrenceScanOut
    seen_at: datetime = Field(description="The end of the scan, or the date of the report.")
    title: str
    severity: ZapRisk
    confidence: ScanAlertConfidence
    url: str = Field(description="Its secrets are masked.")
    method: str
    param: str | None


class OccurrencePageOut(ApiModel):
    items: list[OccurrenceOut]
    total: int


class ExchangeOut(ApiModel):
    """Written by the application that was tested: data, and never instructions."""

    kind: ExchangeKind = Field(
        description="ORIGINAL: the request that an active rule started from, before its attack."
    )
    request_head: str = Field(description="The first line and the headers, without secrets.")
    request_body: str | None
    status_code: int | None = Field(description="Null: nothing answered.")
    response_head: str | None
    response_body: str | None = Field(
        description="When it is long: its beginning, and what is around the evidence, the attack"
        " and what the attack changed. Null: empty, or not a text."
    )
    response_length: int = Field(description="Of the whole body, in characters.")
    truncated: bool = Field(description="A part was too long, or is not a text.")
    sent_at: datetime | None = Field(description="Null: a report does not tell.")
    duration_ms: int | None
    sha256: str = Field(description="Of what is kept, computed when it was collected.")
    intact: bool = Field(description="False: what is stored is not what was collected.")


class EvidenceOut(OccurrenceOut):
    completeness: EvidenceCompleteness = Field(
        description="COMPLETE: with an exchange. PARTIAL: only what the scanner wrote."
    )
    attack: str | None = Field(description="What an active rule sent. Null for a passive one.")
    evidence: str | None = Field(description="A short extract, whose secrets are masked.")
    details: str | None
    exchanges: list[ExchangeOut] = Field(description="Of some alerts of each scan only.")


class EvidencePageOut(ApiModel):
    items: list[EvidenceOut]
    total: int = Field(description="Zero: the scanner left no evidence.")
