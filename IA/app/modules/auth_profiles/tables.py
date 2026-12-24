from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.auth_profiles.enums import (
    AuthMethod,
    AuthTestReason,
    AuthTestStatus,
    AuthTestStep,
    AuthTestVerdict,
)

_TIMESTAMP = DateTime(timezone=True)
_ACTIVE = "status IN ('QUEUED', 'RUNNING')"


def _enum(values: type[StrEnum], name: str) -> Enum:
    return Enum(values, name=name)


class AuthProfile(Base):
    """How ZAP signs in to a target, and how it proves it.

    Users, projects and targets belong to backend-next. Its tables are out of reach, so
    there is no foreign key.
    """

    __tablename__ = "auth_profiles"
    __table_args__ = (
        Index(
            "uq_auth_profiles_name",
            "target_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index("ix_auth_profiles_project_id", "project_id"),
        CheckConstraint("revision > 0", "revision"),
        CheckConstraint("configuration ->> 'method' = method::text", "configuration"),
        CheckConstraint("script_content IS NULL OR method = 'AI_ASSISTED'", "script_method"),
        CheckConstraint(
            "(script_content IS NULL) = (script_hash IS NULL)"
            " AND (script_content IS NULL) = (script_generated_at IS NULL)"
            " AND (script_approved_at IS NULL OR script_content IS NOT NULL)",
            "script",
        ),
        CheckConstraint(
            "(credential_ciphertext IS NULL) = (credentials_updated_at IS NULL)", "credentials"
        ),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    project_id: Mapped[UUID]
    target_id: Mapped[UUID]
    name: Mapped[str] = mapped_column(String(120))
    # The role of the account in the application, such as "customer".
    role: Mapped[str] = mapped_column(String(80))
    # Which test account it is. Shown to everyone who sees the profile.
    test_identity: Mapped[str] = mapped_column(String(160))

    method: Mapped[AuthMethod] = mapped_column(_enum(AuthMethod, "auth_method"))
    # See Configuration and Verification in schemas.py.
    configuration: Mapped[dict[str, Any]] = mapped_column(JSONB)
    verification: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # Encrypted, see app/core/credentials.py.
    credential_ciphertext: Mapped[str | None] = mapped_column(Text)
    credentials_updated_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # Of what a test depends on: a name does not change it.
    revision: Mapped[int] = mapped_column(server_default=text("1"))

    # The Zest script written by the AI of ZAP. It holds no credential.
    script_content: Mapped[str | None] = mapped_column(Text)
    script_hash: Mapped[str | None] = mapped_column(String(64))
    script_generated_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    script_approved_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    script_approved_by: Mapped[UUID | None]

    enabled: Mapped[bool] = mapped_column(server_default=text("true"))
    archived_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    deleted_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_by: Mapped[UUID | None]
    updated_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())

    def forget_script(self) -> None:
        self.script_content = self.script_hash = self.script_generated_at = None
        self.script_approved_at = self.script_approved_by = None


class AuthProfileTest(Base):
    __tablename__ = "auth_profile_tests"
    __table_args__ = (
        Index(
            "uq_auth_profile_tests_active",
            "profile_id",
            unique=True,
            postgresql_where=text(_ACTIVE),
        ),
        Index("ix_auth_profile_tests_profile_id_created_at", "profile_id", "created_at"),
        CheckConstraint("(verdict IS NOT NULL) = (status = 'SUCCEEDED')", "verdict"),
        CheckConstraint("(verdict = 'VERIFIED') = (reason IS NULL)", "reason"),
        CheckConstraint(f"(finished_at IS NULL) = ({_ACTIVE})", "finished"),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    profile_id: Mapped[UUID] = mapped_column(ForeignKey("auth_profiles.id", ondelete="CASCADE"))
    profile_revision: Mapped[int]
    # What backend-next authorized, and until when the test may start.
    scope_revision: Mapped[int]
    allowed_origins: Mapped[list[str]] = mapped_column(JSONB)
    authorized_until: Mapped[datetime] = mapped_column(_TIMESTAMP)

    status: Mapped[AuthTestStatus] = mapped_column(
        _enum(AuthTestStatus, "auth_test_status"), server_default=AuthTestStatus.QUEUED
    )
    step: Mapped[AuthTestStep | None] = mapped_column(_enum(AuthTestStep, "auth_test_step"))
    verdict: Mapped[AuthTestVerdict | None] = mapped_column(
        _enum(AuthTestVerdict, "auth_test_verdict")
    )
    reason: Mapped[AuthTestReason | None] = mapped_column(_enum(AuthTestReason, "auth_test_reason"))
    # See Observations in schemas.py. Never a header, a body or a credential.
    observations: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # The instance, its version and its add-ons: a verdict holds for them only.
    zap_fingerprint: Mapped[str | None] = mapped_column(String(64))

    cancel_requested_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    requested_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    finished_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
