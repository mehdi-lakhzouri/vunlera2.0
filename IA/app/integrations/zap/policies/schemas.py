from collections.abc import Sequence
from datetime import datetime
from typing import Self
from uuid import UUID

from pydantic import Field

from app.core.responses import ApiModel, Record
from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import (
    ZapAlertThreshold,
    ZapAttackStrength,
    ZapMissingReason,
    ZapPolicySource,
    ZapPolicyStatus,
    ZapRisk,
    ZapStaleReason,
    ZapSyncStatus,
)
from app.integrations.zap.policies.compatibility import Compatibility
from app.integrations.zap.tables import ZapRule, ZapScanPolicy, ZapSettings


class _PageQuery(ApiModel):
    page: int = Field(default=1, ge=1, le=100_000)
    limit: int = Field(default=20, ge=1, le=100)


class ZapPoliciesQuery(_PageQuery):
    search: str | None = Field(
        default=None, max_length=150, description="Part of the name or of the description."
    )
    source: ZapPolicySource | None = None
    status: ZapPolicyStatus | None = None


class ZapPolicyRulesQuery(_PageQuery):
    search: str | None = Field(
        default=None, max_length=150, description="Part of the name or of the pluginId."
    )
    enabled: bool | None = None
    available: bool | None = None
    risk: ZapRisk | None = Field(default=None, description="Of one of its alerts, at least.")


class ZapPolicyListItemOut(ApiModel):
    id: UUID
    name: str = Field(description="How ZAP identifies the policy. Unique.")
    description: str | None = Field(description="Official documentation. Null: it has none.")
    source: ZapPolicySource = Field(description="Deduced from the name: ZAP does not tell.")
    source_name: str | None = Field(description="Add-on or image that ships the policy.")
    status: ZapPolicyStatus
    enabled_rules: int
    disabled_rules: int
    missing_rules: int = Field(description="Not in the catalog of rules, or no longer.")
    zap_version: str
    last_synced_at: datetime = Field(description="Last time ZAP had the policy.")
    updated_at: datetime = Field(description="Last change of the policy itself.")

    @classmethod
    def of(cls, row: ZapScanPolicy, compatibility: Compatibility) -> Self:
        enabled = sum(rule["enabled"] for rule in row.rules_config)
        fields = {name: getattr(row, name) for name in cls.model_fields if hasattr(row, name)}
        return cls(
            **fields,
            status=compatibility.status,
            enabled_rules=enabled,
            disabled_rules=len(row.rules_config) - enabled,
            missing_rules=len(compatibility.missing),
        )


class ZapPolicyOut(ZapPolicyListItemOut):
    configuration_hash: str = Field(description="SHA-256 of the configuration of its rules.")
    available: bool = Field(description="In ZAP at the last synchronization.")
    unavailable_at: datetime | None
    created_at: datetime


class ZapPolicyPageOut(ApiModel):
    items: list[ZapPolicyListItemOut]
    total: int


class ZapPolicyAlertOut(Record):
    id: UUID = Field(description="In the catalog of rules.")
    alert_ref: str
    name: str
    risk: ZapRisk | None
    cwe_id: int | None


class ZapPolicyRuleOut(ApiModel):
    plugin_id: int
    enabled: bool
    attack_strength: ZapAttackStrength = Field(
        description="DEFAULT: that of the policy, which the API of ZAP does not tell."
    )
    alert_threshold: ZapAlertThreshold = Field(description="As above. OFF: disabled.")
    dependencies: list[int] = Field(description="Rules that must run before.")
    dependencies_available: bool
    available: bool = Field(description="ZAP has the rule, says the catalog of rules.")
    name: str | None = Field(description="Null, as what follows: not in the catalog of rules.")
    maturity: str | None
    add_on_id: str | None
    alerts: list[ZapPolicyAlertOut]

    @classmethod
    def of(cls, rule: PolicyRule, alerts: Sequence[ZapRule]) -> Self:
        first = alerts[0] if alerts else None
        return cls(
            **rule.model_dump(),
            available=any(alert.available for alert in alerts),
            name=first and first.plugin_name,
            maturity=first and first.maturity,
            add_on_id=next((alert.add_on_id for alert in alerts if alert.add_on_id), None),
            alerts=[ZapPolicyAlertOut.model_validate(alert) for alert in alerts],
        )


class ZapPolicyRulePageOut(ApiModel):
    items: list[ZapPolicyRuleOut]
    total: int


class ZapMissingRuleOut(Record):
    plugin_id: int
    enabled: bool = Field(description="A missing rule only matters when it is enabled.")
    reason: ZapMissingReason


class ZapUnmetRuleOut(Record):
    plugin_id: int
    dependencies: list[int] = Field(description="Those ZAP knows. The one it lacks has no ID.")


class ZapPolicyCompatibilityOut(ApiModel):
    policy_id: UUID
    status: ZapPolicyStatus
    compatible: bool = Field(description="Every enabled rule can run, says what was last read.")
    stale_reasons: list[ZapStaleReason]
    missing_rules: list[ZapMissingRuleOut]
    unmet_dependencies: list[ZapUnmetRuleOut]
    unlisted_rules: list[int] = Field(
        description="Installed rules that the policy did not have when it was read."
    )
    zap_version: str = Field(description="Of the ZAP the policy was read from.")
    policies_synced_at: datetime | None = Field(description="Null: never with this ZAP.")
    rules_synced_at: datetime | None

    @classmethod
    def of(
        cls, row: ZapScanPolicy, compatibility: Compatibility, settings: ZapSettings | None
    ) -> Self:
        return cls(
            policy_id=row.id,
            status=compatibility.status,
            compatible=compatibility.compatible,
            stale_reasons=compatibility.stale_reasons,
            missing_rules=[ZapMissingRuleOut.model_validate(r) for r in compatibility.missing],
            unmet_dependencies=[ZapUnmetRuleOut.model_validate(r) for r in compatibility.unmet],
            unlisted_rules=compatibility.unlisted,
            zap_version=row.zap_version,
            policies_synced_at=settings.policies_synced_at if settings else None,
            rules_synced_at=settings.rules_synced_at if settings else None,
        )


class ZapPolicyStatusCount(ApiModel):
    status: ZapPolicyStatus
    count: int


class ZapPolicySourceCount(ApiModel):
    source: ZapPolicySource
    count: int


class ZapPolicyStatsOut(ApiModel):
    total: int
    by_status: list[ZapPolicyStatusCount] = Field(description="Every status, also at 0.")
    by_source: list[ZapPolicySourceCount] = Field(description="Every source, also at 0.")


class ZapPoliciesSyncOut(ApiModel):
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

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        if row is None or row.policies_sync_attempted_at is None:
            return cls(status=None)
        return cls(
            status=ZapSyncStatus.FAILED if row.policies_sync_error else ZapSyncStatus.SUCCEEDED,
            message=row.policies_sync_error,
            last_attempt_at=row.policies_sync_attempted_at,
            last_success_at=row.policies_synced_at,
            added=row.policies_added,
            modified=row.policies_modified,
            unavailable=row.policies_unavailable,
            zap_version=row.policies_zap_version,
        )
