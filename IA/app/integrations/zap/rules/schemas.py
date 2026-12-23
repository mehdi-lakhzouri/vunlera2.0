from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import Field

from app.core.responses import ApiModel, Record
from app.integrations.zap.enums import ZapRisk, ZapRuleType, ZapSyncStatus
from app.integrations.zap.tables import ZapSettings


class ZapRulesQuery(ApiModel):
    page: int = Field(default=1, ge=1, le=100_000)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(
        default=None, max_length=150, description="Part of a name or of an alert reference."
    )
    type: ZapRuleType | None = None
    risk: ZapRisk | None = None
    cwe: Annotated[int, Field(ge=1, le=100_000)] | None = None
    add_on: Annotated[str, Field(max_length=100)] | None = None
    available: bool | None = None


class ZapRuleListItemOut(Record):
    id: UUID
    plugin_id: int = Field(description="The scan rule. Several alerts can share it.")
    alert_ref: str = Field(description="One alert of the rule. Unique.")
    rule_type: ZapRuleType
    plugin_name: str
    name: str = Field(description="Of the alert.")
    maturity: str | None = Field(description="release, beta or alpha.")
    risk: ZapRisk | None
    cwe_id: int | None
    wasc_id: int | None
    add_on_id: str | None
    available: bool = Field(description="Installed in ZAP at the last synchronization.")
    documentation_url: str | None
    updated_at: datetime = Field(description="Last change of the rule itself.")


class ZapRuleOut(ZapRuleListItemOut):
    description: str | None = Field(description="Text of the ZAP project. Never render as HTML.")
    solution: str | None
    reference_urls: list[str]
    tags: list[str]
    add_on_version: str | None
    help_url: str | None
    documentation_version: str | None = Field(description="Commit of the documentation.")
    zap_version: str
    last_synced_at: datetime
    unavailable_at: datetime | None
    created_at: datetime


class ZapRulePageOut(ApiModel):
    items: list[ZapRuleListItemOut]
    total: int


class ZapRuleTypeCount(ApiModel):
    type: ZapRuleType
    count: int


class ZapRiskCount(ApiModel):
    risk: ZapRisk | None = Field(description="Null: the documentation gives none.")
    count: int


class ZapRuleAddOnCount(ApiModel):
    add_on_id: str | None
    count: int


class ZapRuleStatsOut(ApiModel):
    total: int = Field(description="Alerts, including the unavailable ones.")
    available: int
    unavailable: int
    plugins: int = Field(description="Available scan rules. The counts below are of alerts.")
    undocumented: int
    by_type: list[ZapRuleTypeCount]
    by_risk: list[ZapRiskCount]
    by_add_on: list[ZapRuleAddOnCount]


class ZapRulesSyncOut(ApiModel):
    status: ZapSyncStatus | None = Field(
        description="Of the last attempt. Null: none with the configured ZAP."
    )
    message: str | None = Field(default=None, description="Why the last attempt failed.")
    last_attempt_at: datetime | None = None
    last_success_at: datetime | None = None
    added: int | None = Field(default=None, description="By the last success, as what follows.")
    modified: int | None = None
    unavailable: int | None = None
    zap_version: str | None = None
    documentation_version: str | None = None

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        if row is None or row.rules_sync_attempted_at is None:
            return cls(status=None)
        return cls(
            status=ZapSyncStatus.FAILED if row.rules_sync_error else ZapSyncStatus.SUCCEEDED,
            message=row.rules_sync_error,
            last_attempt_at=row.rules_sync_attempted_at,
            last_success_at=row.rules_synced_at,
            added=row.rules_added,
            modified=row.rules_modified,
            unavailable=row.rules_unavailable,
            zap_version=row.rules_zap_version,
            documentation_version=row.rules_documentation_version,
        )
