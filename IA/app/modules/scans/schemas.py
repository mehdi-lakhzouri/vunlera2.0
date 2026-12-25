from datetime import datetime
from typing import Annotated, ClassVar
from uuid import UUID

from pydantic import ConfigDict, Field, StringConstraints

from app.core.responses import ApiModel, Patch, Record
from app.integrations.zap.enums import ZapCapabilityName
from app.modules.scans.configuration import EffectiveConfiguration, ScanScope, ScanSettings
from app.modules.scans.enums import ScanPreset, ScanStatus, ScanType

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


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


class ScanIn(ScanChoices):
    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    name: Name


class ScanPatch(Patch):
    nullable: ClassVar[frozenset[str]] = frozenset(
        {"customization", "policy_id", "auth_profile_id"}
    )

    name: Name | None = None
    type: ScanType | None = None
    preset: ScanPreset | None = Field(
        default=None, description="Another one than CUSTOM forgets the customization."
    )
    customization: ScanSettings | None = Field(default=None, description="Replaced whole.")
    policy_id: UUID | None = None
    auth_profile_id: UUID | None = None


class PreviewIn(ScanChoices):
    scope: ScanScope


class ValidateIn(ApiModel):
    scope: ScanScope = Field(description="Approved: backend-next has just checked it.")


class ScansQuery(ApiModel):
    # The target comes in the same query.
    model_config = ConfigDict(extra="ignore")

    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(default=None, max_length=120, description="Part of the name.")
    type: ScanType | None = None
    status: ScanStatus | None = None
    archived: bool = False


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
    validated_at: datetime | None
    archived_at: datetime | None
    created_by: UUID | None
    created_at: datetime
    updated_at: datetime


class ScanOut(ScanListItemOut):
    customization: ScanSettings | None
    effective_configuration: EffectiveConfiguration | None = Field(
        description="Null until the validation, and never changed after it."
    )
    configuration_hash: str | None = Field(description="SHA-256 of the effective configuration.")
    validated_by: UUID | None
    updated_by: UUID | None


class ScanPageOut(ApiModel):
    items: list[ScanListItemOut]
    total: int


class ScanIssueOut(ApiModel):
    field: str
    message: str


class ScanPreviewOut(ApiModel):
    configuration: EffectiveConfiguration
    issues: list[ScanIssueOut] = Field(description="What prevents the validation. Empty: nothing.")


class ScanTypeOut(ApiModel):
    type: ScanType
    browser_spiders: bool
    passive_scan: bool
    active_scan: bool = Field(description="It needs a policy.")
    can_be_validated: bool = Field(description="False: only a draft can be saved for now.")


class ScanPresetOut(ApiModel):
    preset: ScanPreset
    settings: ScanSettings = Field(description="Where the customization starts, for CUSTOM.")


class ScanLimitOut(ApiModel):
    field: str = Field(examples=["traditionalSpider.maxDepth"])
    minimum: int
    maximum: int


class ScanEngineOut(ApiModel):
    engine: ZapCapabilityName
    available: bool = Field(description="In ZAP, says its last check.")


class ScanOptionsOut(ApiModel):
    types: list[ScanTypeOut]
    presets: list[ScanPresetOut]
    limits: list[ScanLimitOut]
    engines: list[ScanEngineOut]
