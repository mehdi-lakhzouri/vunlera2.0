from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Computed,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.integrations.zap.enums import ZapRisk
from app.modules.scans.enums import (
    ApiFormat,
    ScanAlertConfidence,
    ScanError,
    ScanPreset,
    ScanResourceSource,
    ScanStatus,
    ScanStep,
    ScanType,
)

_TIMESTAMP = DateTime(timezone=True)
_ON_ZAP = "status IN ('QUEUED', 'RUNNING', 'CANCEL_REQUESTED')"
_NOT_STARTED = "status IN ('DRAFT', 'READY')"
_NOT_VALIDATED = "status = 'DRAFT' OR imported_at IS NOT NULL"
_NEVER_RAN = f"{_NOT_STARTED} OR imported_at IS NOT NULL"


class Scan(Base):
    """A scan of a target: its configuration, then its one execution.

    Users, projects and targets belong to backend-next. Its tables are out of reach, so
    there is no foreign key.
    """

    __tablename__ = "scans"
    __table_args__ = (
        Index("ix_scans_target_id_created_at", "target_id", "created_at"),
        Index("ix_scans_project_id", "project_id"),
        Index("ix_scans_api_description_id", "api_description_id"),
        CheckConstraint("customization IS NULL OR preset = 'CUSTOM'", "customization"),
        CheckConstraint(
            f"({_NOT_VALIDATED}) = (effective_configuration IS NULL)"
            f" AND ({_NOT_VALIDATED}) = (configuration_hash IS NULL)"
            f" AND ({_NOT_VALIDATED}) = (validated_at IS NULL)",
            "validated",
        ),
        CheckConstraint("imported_at IS NULL OR status = 'COMPLETED'", "imported"),
        # ZAP has one session, so it runs one scan at a time.
        Index(
            "uq_scans_on_zap",
            text("(true)"),
            unique=True,
            postgresql_where=text(_ON_ZAP),
        ),
        CheckConstraint(f"(finished_at IS NULL) = ({_NOT_STARTED} OR {_ON_ZAP})", "finished"),
        CheckConstraint(f"(authorized_until IS NULL) = ({_NEVER_RAN})", "authorized"),
        CheckConstraint("(error IS NOT NULL) = (status IN ('FAILED', 'TIMEOUT'))", "error"),
        CheckConstraint("progress BETWEEN 0 AND 100", "progress"),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012

    # Chosen by backend-next, which audits it first.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    project_id: Mapped[UUID]
    target_id: Mapped[UUID]
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[ScanType] = mapped_column(Enum(ScanType, name="scan_type"))
    preset: Mapped[ScanPreset] = mapped_column(Enum(ScanPreset, name="scan_preset"))
    status: Mapped[ScanStatus] = mapped_column(
        Enum(ScanStatus, name="scan_status"), server_default=ScanStatus.DRAFT
    )
    # What the user changed. See ScanSettings.
    customization: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # A policy that leaves ZAP stays in the catalog.
    policy_id: Mapped[UUID | None] = mapped_column(ForeignKey("zap_scan_policies.id"))
    # NULL: anonymous. A validated scan also keeps the reference in its configuration.
    auth_profile_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("auth_profiles.id", ondelete="SET NULL")
    )

    # The API that ZAP calls too. See ApiImportChoice.
    api_import: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # The file in it, so that it stays as long as the scan.
    api_description_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("scan_api_descriptions.id"),
        Computed("(api_import ->> 'descriptionId')::uuid", persisted=True),
    )

    # What follows the scan. It changes nothing for ZAP. See AutoAnalysis.
    auto_analysis: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))

    # Written once, by the validation. See EffectiveConfiguration.
    effective_configuration: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    configuration_hash: Mapped[str | None] = mapped_column(String(64))
    validated_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    validated_by: Mapped[UUID | None]

    # The results come from a report of another ZAP: nothing ran here.
    imported_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)

    # The execution
    step: Mapped[ScanStep | None] = mapped_column(Enum(ScanStep, name="scan_step"))
    # Of the step, as ZAP tells it. NULL: unknown.
    progress: Mapped[int | None] = mapped_column(SmallInteger)
    # Counts and warnings. See ScanSummary.
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # What became of each rule of the attack. See ScanAttackRule.
    attack_rules: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB(none_as_null=True))
    error: Mapped[ScanError | None] = mapped_column(Enum(ScanError, name="scan_error"))
    # The end of the engagement: the scan stops there.
    authorized_until: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    started_by: Mapped[UUID | None]
    cancel_requested_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    queued_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    started_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # The last sign of life of the worker.
    heartbeat_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    finished_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)

    archived_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_by: Mapped[UUID | None]
    updated_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())

    @property
    def duration_seconds(self) -> int | None:
        if self.started_at is None:
            return None
        return round(((self.finished_at or datetime.now(UTC)) - self.started_at).total_seconds())


class ApiDescription(Base):
    """The file that describes an API, for the scans of a target. It never changes."""

    __tablename__ = "scan_api_descriptions"
    __table_args__ = (Index("ix_scan_api_descriptions_target_id", "target_id"),)

    # Chosen by backend-next, which audits it first.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    project_id: Mapped[UUID]
    target_id: Mapped[UUID]
    format: Mapped[ApiFormat] = mapped_column(Enum(ApiFormat, name="api_format"))
    file_name: Mapped[str] = mapped_column(String(200))
    # As api_description.py read it.
    content: Mapped[str] = mapped_column(Text)
    content_hash: Mapped[str] = mapped_column(String(64))
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())


class ScanResource(Base):
    """An address of the application that a scan found, inside its scope."""

    __tablename__ = "scan_resources"
    __table_args__ = (Index("ix_scan_resources_scan_id_url", "scan_id", "url"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    scan_id: Mapped[UUID] = mapped_column(ForeignKey("scans.id", ondelete="CASCADE"))
    source: Mapped[ScanResourceSource] = mapped_column(
        Enum(ScanResourceSource, name="scan_resource_source")
    )
    # Without its secrets: see masking.py.
    url: Mapped[str] = mapped_column(String(600))
    # NULL: ZAP does not tell them for a browser, nor for an API.
    method: Mapped[str | None] = mapped_column(String(20))
    status_code: Mapped[int | None]


class ScanAlert(Base):
    """An alert, as ZAP raised it: nobody judged it.

    Its description, its remediation and its documentation are in zap_rules.
    """

    __tablename__ = "scan_alerts"
    __table_args__ = (
        Index("ix_scan_alerts_scan_id_risk", "scan_id", "risk"),
        UniqueConstraint("scan_id", "zap_alert_id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    scan_id: Mapped[UUID] = mapped_column(ForeignKey("scans.id", ondelete="CASCADE"))
    # In the session of ZAP that the scan had. NULL: of a report.
    zap_alert_id: Mapped[int | None]
    plugin_id: Mapped[int]
    # The key of zap_rules, which may not have it: there is no foreign key.
    alert_ref: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(300))
    risk: Mapped[ZapRisk] = mapped_column(Enum(ZapRisk, name="zap_risk"))
    confidence: Mapped[ScanAlertConfidence] = mapped_column(
        Enum(ScanAlertConfidence, name="scan_alert_confidence")
    )
    cwe_id: Mapped[int | None]
    wasc_id: Mapped[int | None]
    # Without their secrets: see masking.py.
    url: Mapped[str] = mapped_column(String(600))
    method: Mapped[str] = mapped_column(String(20))
    param: Mapped[str | None] = mapped_column(String(300))
    attack: Mapped[str | None] = mapped_column(String(600))
    evidence: Mapped[str | None] = mapped_column(String(600))
    details: Mapped[str | None] = mapped_column(Text)
