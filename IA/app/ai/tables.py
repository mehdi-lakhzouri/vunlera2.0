"""Tables of the LLM configuration and usage."""

from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Computed,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.ai.enums import (
    ModelType,
    ProfileName,
    ProviderStatus,
    ProviderType,
    ThinkingMode,
    UsageStatus,
)
from app.core.database import Base

_TIMESTAMP = DateTime(timezone=True)
_USD = Numeric(14, 6)
_PRICE = Numeric(12, 6)


def _enum(values: type[StrEnum], name: str) -> Enum:
    return Enum(values, name=name)


class _Entity:
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())


class _MutableEntity(_Entity):
    updated_at: Mapped[datetime] = mapped_column(
        _TIMESTAMP, server_default=func.now(), onupdate=func.now()
    )
    # Reads the timestamps back with the INSERT or UPDATE: an async session cannot
    # load them later.
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012


class AiProvider(_MutableEntity, Base):
    __tablename__ = "ai_providers"

    name: Mapped[str] = mapped_column(String(80), unique=True)
    provider_type: Mapped[ProviderType] = mapped_column(_enum(ProviderType, "ai_provider_type"))
    base_url: Mapped[str | None] = mapped_column(String(500))
    # Encrypted API key: see app/ai/credentials.py.
    credential_ciphertext: Mapped[str] = mapped_column(Text)
    enabled: Mapped[bool] = mapped_column(server_default=text("true"))
    status: Mapped[ProviderStatus] = mapped_column(
        _enum(ProviderStatus, "ai_provider_status"), server_default=ProviderStatus.UNTESTED
    )
    last_tested_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # One of our error codes, never the message of the provider.
    last_error: Mapped[str | None] = mapped_column(String(40))
    # Users of backend-next. Its tables are out of reach, so there is no foreign key.
    created_by: Mapped[UUID | None]
    updated_by: Mapped[UUID | None]


class AiModel(_MutableEntity, Base):
    __tablename__ = "ai_models"
    __table_args__ = (
        # A deleted model can be registered again.
        Index(
            "uq_ai_models_registered",
            "provider_id",
            "model_identifier",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        CheckConstraint("context_window > 0", "context_window"),
        CheckConstraint("max_output_tokens > 0", "max_output_tokens"),
        CheckConstraint("input_cost_per_million >= 0 AND output_cost_per_million >= 0", "costs"),
    )

    provider_id: Mapped[UUID] = mapped_column(ForeignKey("ai_providers.id"))
    model_identifier: Mapped[str] = mapped_column(String(160))
    display_name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(String(500))
    model_type: Mapped[ModelType] = mapped_column(_enum(ModelType, "ai_model_type"))
    context_window: Mapped[int]
    # NULL for an embedding model.
    max_output_tokens: Mapped[int | None]
    capabilities: Mapped[dict[str, Any]] = mapped_column(JSONB)
    input_cost_per_million: Mapped[Decimal] = mapped_column(_PRICE)
    output_cost_per_million: Mapped[Decimal] = mapped_column(_PRICE)
    enabled: Mapped[bool] = mapped_column(server_default=text("true"))
    # The row stays: what the model consumed still counts in the budget.
    deleted_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)

    provider: Mapped[AiProvider] = relationship(lazy="joined", innerjoin=True)


class AiModelProfile(_MutableEntity, Base):
    __tablename__ = "ai_model_profiles"
    __table_args__ = (
        CheckConstraint("fallback_model_id <> primary_model_id", "distinct_fallback"),
        CheckConstraint("timeout_seconds > 0 AND max_retries >= 0", "bounds"),
    )

    name: Mapped[ProfileName] = mapped_column(_enum(ProfileName, "ai_profile_name"), unique=True)
    description: Mapped[str | None] = mapped_column(String(500))
    primary_model_id: Mapped[UUID] = mapped_column(ForeignKey("ai_models.id"))
    fallback_model_id: Mapped[UUID | None] = mapped_column(ForeignKey("ai_models.id"))
    temperature: Mapped[Decimal | None] = mapped_column(Numeric(3, 2))
    # NULL for the EMBEDDING profile.
    max_output_tokens: Mapped[int | None]
    thinking_mode: Mapped[ThinkingMode] = mapped_column(
        _enum(ThinkingMode, "ai_thinking_mode"), server_default=ThinkingMode.DEFAULT
    )
    timeout_seconds: Mapped[int]
    max_retries: Mapped[int]
    enabled: Mapped[bool] = mapped_column(server_default=text("true"))
    version: Mapped[int] = mapped_column(server_default=text("1"))

    primary_model: Mapped[AiModel] = relationship(foreign_keys=[primary_model_id], lazy="raise")
    fallback_model: Mapped[AiModel | None] = relationship(
        foreign_keys=[fallback_model_id], lazy="raise"
    )


class AiUsageLog(_Entity, Base):
    """One row per attempt, without the prompt or the answer."""

    __tablename__ = "ai_usage_logs"
    __table_args__ = (
        Index("ix_ai_usage_logs_created_at", "created_at"),
        Index(
            "ix_ai_usage_logs_agent_run_id",
            "agent_run_id",
            postgresql_where=text("agent_run_id IS NOT NULL"),
        ),
        Index(
            "ix_ai_usage_logs_agent_span_id",
            "agent_span_id",
            postgresql_where=text("agent_span_id IS NOT NULL"),
        ),
    )

    request_id: Mapped[UUID]
    correlation_id: Mapped[str] = mapped_column(String(64))
    attempt_number: Mapped[int]
    project_id: Mapped[UUID | None]
    user_id: Mapped[UUID | None]
    # No foreign key: what was spent outlives the run.
    agent_run_id: Mapped[UUID | None]
    # The span that made the call, for the same reason. It is erased first.
    agent_span_id: Mapped[UUID | None]
    provider_id: Mapped[UUID] = mapped_column(ForeignKey("ai_providers.id"))
    model_id: Mapped[UUID] = mapped_column(ForeignKey("ai_models.id"))
    # NULL for a connection test.
    profile_id: Mapped[UUID | None] = mapped_column(ForeignKey("ai_model_profiles.id"))
    input_tokens: Mapped[int] = mapped_column(server_default=text("0"))
    output_tokens: Mapped[int] = mapped_column(server_default=text("0"))
    total_tokens: Mapped[int] = mapped_column(
        Computed("input_tokens + output_tokens", persisted=True)
    )
    # The highest possible cost until the attempt ends, then the real one.
    estimated_cost_usd: Mapped[Decimal] = mapped_column(_USD)
    latency_ms: Mapped[int | None]
    status: Mapped[UsageStatus] = mapped_column(_enum(UsageStatus, "ai_usage_status"))
    error_code: Mapped[str | None] = mapped_column(String(40))
    fallback_used: Mapped[bool]


class AiPolicy(_MutableEntity, Base):
    """The single row named "global", created by the migration."""

    __tablename__ = "ai_policies"
    __table_args__ = (
        CheckConstraint("daily_budget_usd >= 0 AND monthly_budget_usd >= 0", "budgets"),
        CheckConstraint(
            "max_tokens_per_request > 0 AND max_requests_per_minute > 0"
            " AND max_concurrent_requests > 0",
            "limits",
        ),
    )

    name: Mapped[str] = mapped_column(String(80), unique=True)
    description: Mapped[str | None] = mapped_column(String(500))
    daily_budget_usd: Mapped[Decimal] = mapped_column(_USD)
    monthly_budget_usd: Mapped[Decimal] = mapped_column(_USD)
    max_tokens_per_request: Mapped[int]
    max_requests_per_minute: Mapped[int]
    max_concurrent_requests: Mapped[int]
    fallback_enabled: Mapped[bool]
    sensitive_data_redaction: Mapped[bool]
    enabled: Mapped[bool]
