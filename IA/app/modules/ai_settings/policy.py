"""The limits that apply to every LLM call."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, ClassVar
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import func, select

from app.ai.guardrails.limits import read_policy
from app.ai.tables import AiProvider
from app.core.database import SessionDep
from app.core.responses import ApiResponse, success
from app.modules.ai_settings.common import Patch, Record, invalid

router = APIRouter(prefix="/policy", tags=["AI policy"])

Budget = Annotated[Decimal, Field(ge=0, le=1_000_000, decimal_places=6)]


class PolicyOut(Record):
    name: str
    description: str | None
    daily_budget_usd: float
    monthly_budget_usd: float
    max_tokens_per_request: int
    max_requests_per_minute: int
    max_concurrent_requests: int
    allowed_provider_ids: list[UUID] | None = Field(description="Null: every enabled provider.")
    fallback_enabled: bool
    sensitive_data_redaction: bool
    enabled: bool = Field(description="False stops every LLM call.")
    updated_at: datetime


class PolicyPatch(Patch):
    nullable: ClassVar = frozenset({"description", "allowed_provider_ids"})

    description: Annotated[str, Field(max_length=500)] | None = None
    daily_budget_usd: Budget | None = None
    monthly_budget_usd: Budget | None = None
    max_tokens_per_request: Annotated[int, Field(gt=0, le=10_000_000)] | None = None
    max_requests_per_minute: Annotated[int, Field(gt=0, le=10_000)] | None = None
    max_concurrent_requests: Annotated[int, Field(gt=0, le=1_000)] | None = None
    allowed_provider_ids: Annotated[list[UUID], Field(min_length=1, max_length=100)] | None = None
    fallback_enabled: bool | None = None
    sensitive_data_redaction: bool | None = None
    enabled: bool | None = None


@router.get("", summary="The current limits.")
async def get_policy(session: SessionDep) -> ApiResponse[PolicyOut]:
    return success(PolicyOut.model_validate(await read_policy(session)))


@router.patch("", summary="Change the limits, or stop every LLM call.")
async def update_policy(body: PolicyPatch, session: SessionDep) -> ApiResponse[PolicyOut]:
    if body.allowed_provider_ids:
        wanted = set(body.allowed_provider_ids)
        found = await session.scalar(
            select(func.count()).select_from(AiProvider).where(AiProvider.id.in_(wanted))
        )
        if found != len(wanted):
            raise invalid("allowedProviderIds", "contains an unknown provider")
    policy = await read_policy(session)
    body.apply_to(policy)
    await session.flush()
    return success(PolicyOut.model_validate(policy))
