from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.scans.enums import ScanPreset, ScanStatus, ScanType

_TIMESTAMP = DateTime(timezone=True)


class Scan(Base):
    """A scan of a target. Nothing executes it yet.

    Users, projects and targets belong to backend-next. Its tables are out of reach, so
    there is no foreign key.
    """

    __tablename__ = "scans"
    __table_args__ = (
        Index("ix_scans_target_id_created_at", "target_id", "created_at"),
        Index("ix_scans_project_id", "project_id"),
        CheckConstraint("customization IS NULL OR preset = 'CUSTOM'", "customization"),
        CheckConstraint(
            "(status = 'DRAFT') = (effective_configuration IS NULL)"
            " AND (status = 'DRAFT') = (configuration_hash IS NULL)"
            " AND (status = 'DRAFT') = (validated_at IS NULL)",
            "validated",
        ),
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

    # Written once, by the validation. See EffectiveConfiguration.
    effective_configuration: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    configuration_hash: Mapped[str | None] = mapped_column(String(64))
    validated_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    validated_by: Mapped[UUID | None]

    archived_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_by: Mapped[UUID | None]
    updated_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
