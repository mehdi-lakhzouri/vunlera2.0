"""The limits that apply to every LLM call."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, ClassVar

from fastapi import APIRouter
from pydantic import Field

from app.ai.guardrails.limits import read_policy
from app.core.database import SessionDep
from app.core.responses import ApiResponse, Record, success
from app.modules.ai_settings.common import Patch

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
    fallback_enabled: bool
    sensitive_data_redaction: bool
    enabled: bool = Field(description="False stops every LLM call.")
    updated_at: datetime


class PolicyPatch(Patch):
    nullable: ClassVar = frozenset({"description"})

    description: Annotated[str, Field(max_length=500)] | None = None
    daily_budget_usd: Budget | None = None
    monthly_budget_usd: Budget | None = None
    max_tokens_per_request: Annotated[int, Field(ge=1, le=10_000_000)] | None = None
    max_requests_per_minute: Annotated[int, Field(ge=1, le=10_000)] | None = None
    max_concurrent_requests: Annotated[int, Field(ge=1, le=1_000)] | None = None
    fallback_enabled: bool | None = None
    sensitive_data_redaction: bool | None = None
    enabled: bool | None = None


@router.get("", summary="The current limits.")
async def get_policy(session: SessionDep) -> ApiResponse[PolicyOut]:
    return success(PolicyOut.model_validate(await read_policy(session)))


@router.patch("", summary="Change the limits, or stop every LLM call.")
async def update_policy(body: PolicyPatch, session: SessionDep) -> ApiResponse[PolicyOut]:
    policy = await read_policy(session)
    body.apply_to(policy)
    await session.flush()
    return success(PolicyOut.model_validate(policy))
