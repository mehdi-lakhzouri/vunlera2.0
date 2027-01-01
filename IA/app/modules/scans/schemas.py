from datetime import datetime
from typing import Annotated, ClassVar, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, ConfigDict, Field, StringConstraints, model_validator

from app.core.responses import ApiModel, Patch, Record
from app.integrations.zap.enums import ZapCallbackService, ZapCapabilityName
from app.modules.auth_profiles.enums import AuthTestReason
from app.modules.auth_profiles.schemas import Page
from app.modules.scans.configuration import EffectiveConfiguration, ScanScope, ScanSettings
from app.modules.scans.enums import (
    ApiFormat,
    ApiOperationLeftOut,
    ScanBlocker,
    ScanError,
    ScanPreset,
    ScanRuleState,
    ScanStatus,
    ScanStep,
    ScanType,
    ScanWarning,
)
from app.modules.validation.enums import Blocker

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]

MOST_ANALYSED = 500


class AutoAnalysis(ApiModel):
    """What the Validation Agent does with the findings, once the scan is COMPLETED."""

    max_findings: int | None = Field(
        ge=1, le=MOST_ANALYSED, description="The most serious first. Null: all of them."
    )


class ApiImportChoice(ApiModel):
    """The description of an API: ZAP calls its operations before it analyses or attacks."""

    format: ApiFormat
    address: Page | None = Field(
        default=None,
        description="Inside the scope. Of the description, or of the API itself for GRAPHQL.",
    )
    description_id: UUID | None = Field(
        default=None, description="A file of the same target. Not for GRAPHQL."
    )
    allow_writes: bool = Field(
        default=False,
        description="Also call what may change data. GRAPHQL and SOAP need it: they do not tell"
        " a read from a write.",
    )

    @model_validator(mode="after")
    def _one_source(self) -> Self:
        if (self.address is None) == (self.description_id is None):
            raise ValueError("needs either an address or a file")
        if self.format is ApiFormat.GRAPHQL and self.address is None:
            raise ValueError("GRAPHQL needs the address of the API")
        return self


class ScanChoices(ApiModel):
    type: ScanType
    preset: ScanPreset = ScanPreset.BALANCED
    customization: ScanSettings | None = Field(
        default=None, description="For CUSTOM only. What is left out is as in BALANCED."
    )
    policy_id: UUID | None = Field(default=None, description="For ACTIVE and FULL only.")
    auth_profile_id: UUID | None = Field(
        default=None, description="Of the same target. Null: anonymous."
    )
    api_import: ApiImportChoice | None = Field(
        default=None, description="Null: only what the spiders find."
    )
    auto_analysis: AutoAnalysis | None = Field(
        default=None, description="Not for DISCOVERY. Null: no analysis starts by itself."
    )


class ScanIn(ScanChoices):
    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    name: Name


class ScanPatch(Patch):
    nullable: ClassVar[frozenset[str]] = frozenset(
        {"customization", "policy_id", "auth_profile_id", "api_import", "auto_analysis"}
    )

    name: Name | None = None
    type: ScanType | None = None
    preset: ScanPreset | None = Field(
        default=None, description="Another one than CUSTOM forgets the customization."
    )
    customization: ScanSettings | None = Field(default=None, description="Replaced whole.")
    policy_id: UUID | None = None
    auth_profile_id: UUID | None = None
    api_import: ApiImportChoice | None = Field(default=None, description="Replaced whole.")
    auto_analysis: AutoAnalysis | None = None


class PreviewIn(ScanChoices):
    scope: ScanScope


class ValidateIn(ApiModel):
    scope: ScanScope = Field(description="Approved: backend-next has just checked it.")


class ApiDescriptionIn(ApiModel):
    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    format: Literal[ApiFormat.OPENAPI, ApiFormat.SOAP] = Field(
        description="ZAP records nothing of a GraphQL API that a file describes."
    )
    file_name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\p{Cc}]+$"
        ),
    ]
    content: str = Field(description="JSON, YAML, or XML for SOAP. At most 5 MB.")


class ApiDescriptionOut(Record):
    id: UUID
    format: ApiFormat
    file_name: str
    content_hash: str = Field(description="SHA-256 of what was read in the file.")
    created_at: datetime


class StartIn(ApiModel):
    scope: ScanScope = Field(description="As it is now: it must be the validated one.")
    authorized_until: AwareDatetime = Field(description="The end of the engagement.")


class _ScanFilters(ApiModel):
    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(default=None, max_length=120, description="Part of the name.")
    type: ScanType | None = None
    archived: bool = False


class ScansQuery(_ScanFilters):
    # The target comes in the same query.
    model_config = ConfigDict(extra="ignore")

    status: ScanStatus | None = None


class ScansSearchIn(_ScanFilters):
    """In a body: a user can reach more targets than an address can hold."""

    target_ids: list[UUID] = Field(
        max_length=20_000, description="Those of the user, says backend-next."
    )
    preset: ScanPreset | None = None
    statuses: list[ScanStatus] = Field(
        default_factory=list[ScanStatus], description="One of them. Empty: any."
    )
    sort_by: Literal["createdAt", "startedAt", "name"] = "createdAt"
    sort_order: Literal["asc", "desc"] = "desc"


class ScanAlertCounts(Record):
    high: int = 0
    medium: int = 0
    low: int = 0
    informational: int = 0


class ScanSignIn(Record):
    """The session of the profile in the application."""

    signed_in: bool = Field(description="Seen on the proof page, at the last check.")
    reason: AuthTestReason | None = Field(description="Why it is not signed in.")
    checked_at: datetime
    sign_ins: int = Field(description="More than one: the session ended during the scan.")


class ScanAttack(Record):
    """The active scan, as ZAP counts it."""

    requests: int
    rules_total: int
    rules_done: int
    rules_skipped: int = Field(description="They took too long, or do not apply.")
    current_rule: str | None


class ScanApiImport(Record):
    """What ZAP called of the API that was described."""

    operations: int | None = Field(description="Given to ZAP. Null: it finds them by itself.")
    left_out: int | None = Field(description="Of the description, and not called. Null: unknown.")
    requests: int = Field(description="Made during the import, the redirections included.")
    problem: str | None = Field(default=None, description="Why nothing was imported.")


class ScanCallbacks(Record):
    """The calls that the attack asked the application to make, as ZAP counts them."""

    service: ZapCallbackService
    sent: int | None = Field(
        description="Attacks that asked for a call. Zero: no rule needed one, or ZAP could not"
        " use the service. Null: ZAP does not tell."
    )
    received: int | None = Field(
        description="Calls that arrived. None proves nothing: the application may be unable to"
        " reach the server."
    )


class ScanAttackRule(Record):
    """A rule of the attack, as ZAP left it."""

    plugin_id: int
    name: str
    host: str = Field(description="ZAP runs every rule on each origin of the scope.")
    state: ScanRuleState
    reason: str | None = Field(description="Why it was skipped, in the words of ZAP.")
    requests: int = Field(description="Zero: it found nothing to try.")
    alerts: int
    seconds: int


class ScanAnalysis(Record):
    """The analyses that started by themselves. What they propose is with each finding."""

    started: int
    left: int = Field(
        description="Findings that could be analysed too, and wait for somebody to ask."
    )
    blocker: Blocker | None = Field(description="Why they are left. Null: the chosen maximum.")


class ScanSummary(Record):
    """Counts of ZAP while the scan runs, then of what is stored."""

    resources: int | None = Field(
        default=None, description="Different addresses kept. Null until the end."
    )
    messages: int | None = Field(default=None, description="Requests made through ZAP.")
    alerts: ScanAlertCounts | None = Field(
        default=None, description="By severity. Null: nothing was analysed."
    )
    pending_analysis: int | None = Field(
        default=None, description="Messages that ZAP has not analysed. Null: unknown."
    )
    sign_in: ScanSignIn | None = Field(default=None, description="Null: anonymous.")
    api_import: ScanApiImport | None = Field(default=None, description="Null: no API to call.")
    attack: ScanAttack | None = Field(default=None, description="Null: nothing was attacked.")
    callbacks: ScanCallbacks | None = Field(
        default=None, description="Null: no service was ready, or nothing was attacked."
    )
    analysis: ScanAnalysis | None = Field(
        default=None, description="Null: not asked for, or not started yet."
    )
    retries: int = Field(
        default=0,
        description="Times that ZAP or the application did not answer, and was asked again.",
    )
    partial: bool = Field(
        default=True, description="False: every step ended. It does not prove a full coverage."
    )
    warnings: list[ScanWarning] = Field(default_factory=list[ScanWarning])


class ScanListItemOut(Record):
    id: UUID
    project_id: UUID
    target_id: UUID
    name: str
    type: ScanType
    preset: ScanPreset
    status: ScanStatus
    policy_id: UUID | None
    auth_profile_id: UUID | None
    api_import: ApiImportChoice | None = Field(description="Null: only what the spiders find.")
    step: ScanStep | None = Field(description="Null when the scan does not run.")
    progress: int | None = Field(
        description="Of the step, in percent, as ZAP estimates it. Null: unknown."
    )
    error: ScanError | None = Field(description="Why it failed, or did not end in time.")
    summary: ScanSummary | None = Field(description="Null until it runs.")
    queued_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None
    duration_seconds: int | None = Field(description="So far, for a running scan.")
    validated_at: datetime | None
    imported_at: datetime | None = Field(
        description="From the report of another ZAP: this one ran nothing. Null: it did."
    )
    archived_at: datetime | None
    created_by: UUID | None
    created_at: datetime
    updated_at: datetime


class ScanOut(ScanListItemOut):
    attack_rules: list[ScanAttackRule] | None = Field(
        description="Null until the scan is over, or when nothing was attacked."
    )
    customization: ScanSettings | None
    auto_analysis: AutoAnalysis | None
    effective_configuration: EffectiveConfiguration | None = Field(
        description="Null until the validation, and never changed after it."
    )
    configuration_hash: str | None = Field(description="SHA-256 of the effective configuration.")
    validated_by: UUID | None
    started_by: UUID | None
    cancel_requested_at: datetime | None
    updated_by: UUID | None


class ScanPageOut(ApiModel):
    items: list[ScanListItemOut]
    total: int


class ScanIssueOut(ApiModel):
    field: str
    message: str


class ApiOperationOut(ApiModel):
    method: str
    name: str = Field(description="Its path, or its name for SOAP.")
    left_out: ApiOperationLeftOut | None = Field(description="Null: ZAP calls it.")


class ApiOperationsOut(ApiModel):
    """What a file describes, and what the scan would call of it."""

    title: str | None
    kept: int
    total: int
    operations: list[ApiOperationOut] = Field(description="The first ones, those kept before.")


class ScanPreviewOut(ApiModel):
    configuration: EffectiveConfiguration
    api: ApiOperationsOut | None = Field(
        description="Null without a file: only the scan reads an address."
    )
    issues: list[ScanIssueOut] = Field(description="What prevents the validation. Empty: nothing.")
    notices: list[ScanIssueOut] = Field(description="What to know. They prevent nothing.")


class ScanBlockerOut(ApiModel):
    code: ScanBlocker
    missing_add_ons: list[str] = Field(default=[], description="For ADD_ONS_MISSING only.")


class ScanTypeOut(ApiModel):
    type: ScanType
    passive_scan: bool
    active_scan: bool = Field(description="It needs a policy.")
    blocker: ScanBlockerOut | None = Field(
        description="What to fix first before this type can run. Null: nothing."
    )


class ScanPresetOut(ApiModel):
    preset: ScanPreset
    settings: ScanSettings = Field(description="Where the customization starts, for CUSTOM.")


class ScanLimitOut(ApiModel):
    field: str = Field(examples=["traditionalSpider.maxDepth"])
    minimum: int
    maximum: int


class ScanEngineOut(ApiModel):
    engine: ZapCapabilityName
    available: bool = Field(description="In ZAP, says its last check, and allowed here.")


class ScanOptionsOut(ApiModel):
    types: list[ScanTypeOut]
    presets: list[ScanPresetOut]
    limits: list[ScanLimitOut]
    engines: list[ScanEngineOut]
