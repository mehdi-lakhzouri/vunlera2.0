"""What the LLM calls consumed. Days are in UTC."""

from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import Date, cast, func, select

from app.ai.enums import UsageStatus
from app.ai.guardrails.limits import spent_usd
from app.ai.tables import AiUsageLog
from app.core.database import SessionDep
from app.core.responses import ApiModel, ApiResponse, success

router = APIRouter(prefix="/usage", tags=["AI usage"])


class Totals(ApiModel):
    attempts: int
    failures: int
    input_tokens: int
    output_tokens: int
    cost_usd: float
    average_latency_ms: int | None


class ModelTotals(Totals):
    model_id: UUID


class DayTotals(Totals):
    day: date


class ErrorCount(ApiModel):
    error_code: str
    count: int


class UsageOut(ApiModel):
    since: datetime
    spent_today_usd: float
    spent_this_month_usd: float
    totals: Totals
    by_model: list[ModelTotals]
    by_day: list[DayTotals]
    errors: list[ErrorCount]


_latency = func.avg(AiUsageLog.latency_ms).filter(AiUsageLog.status == UsageStatus.SUCCEEDED)
_TOTALS: tuple[Any, ...] = (
    func.count().label("attempts"),
    func.count().filter(AiUsageLog.status == UsageStatus.FAILED).label("failures"),
    func.coalesce(func.sum(AiUsageLog.input_tokens), 0).label("input_tokens"),
    func.coalesce(func.sum(AiUsageLog.output_tokens), 0).label("output_tokens"),
    func.coalesce(func.sum(AiUsageLog.estimated_cost_usd), 0).label("cost_usd"),
    func.round(_latency).label("average_latency_ms"),
)


@router.get("", summary="Tokens, estimated cost, latency and errors.")
async def get_usage(
    session: SessionDep, days: Annotated[int, Query(ge=1, le=365)] = 30
) -> ApiResponse[UsageOut]:
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    since = today - timedelta(days=days - 1)
    period = AiUsageLog.created_at >= since
    day = cast(func.timezone("UTC", AiUsageLog.created_at), Date)
    count = func.count()

    totals = (await session.execute(select(*_TOTALS).where(period))).mappings().one()
    by_model = await session.execute(
        select(AiUsageLog.model_id, *_TOTALS)
        .where(period)
        .group_by(AiUsageLog.model_id)
        .order_by(func.sum(AiUsageLog.estimated_cost_usd).desc())
    )
    by_day = await session.execute(
        select(day.label("day"), *_TOTALS).where(period).group_by(day).order_by(day)
    )
    errors = await session.execute(
        select(AiUsageLog.error_code, count)
        .where(period, AiUsageLog.error_code.is_not(None))
        .group_by(AiUsageLog.error_code)
        .order_by(count.desc())
    )
    spent_today, spent_this_month = await spent_usd(session)
    return success(
        UsageOut(
            since=since,
            spent_today_usd=float(spent_today),
            spent_this_month_usd=float(spent_this_month),
            totals=Totals(**totals),
            by_model=[ModelTotals(**row) for row in by_model.mappings()],
            by_day=[DayTotals(**row) for row in by_day.mappings()],
            errors=[ErrorCount(error_code=code, count=number) for code, number in errors if code],
        )
    )
