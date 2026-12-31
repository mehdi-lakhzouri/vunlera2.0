"""Budgets and rates of the "global" policy.

`ai_usage_logs` is the only counter. Under one lock, an attempt is checked against
the policy and recorded at its highest possible cost, so that parallel calls cannot
spend the same dollar. `settle` then writes the real cost. A process that dies in
between leaves the higher amount, never a free call.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import UsageStatus
from app.ai.errors import LlmError, LlmErrorCode
from app.ai.schemas.llm import RunLimits, RunUsage
from app.ai.tables import AiPolicy, AiUsageLog

_LOCK_ID = 7_310_442_002
# Longer than any allowed timeout: an older PENDING row belongs to a dead process.
_STALE_AFTER = timedelta(minutes=15)


async def read_policy(session: AsyncSession) -> AiPolicy:
    return (await session.scalars(select(AiPolicy).where(AiPolicy.name == "global"))).one()


async def spent_usd(session: AsyncSession) -> tuple[Decimal, Decimal]:
    """Today and this month, in UTC."""
    now = datetime.now(UTC)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    cost = func.sum(AiUsageLog.estimated_cost_usd)
    row = (
        await session.execute(
            select(
                func.coalesce(cost.filter(AiUsageLog.created_at >= today), 0),
                func.coalesce(cost, 0),
            ).where(AiUsageLog.created_at >= today.replace(day=1))
        )
    ).one()
    return row[0], row[1]


def over_budget(policy: AiPolicy, spent: tuple[Decimal, Decimal], cost: Decimal) -> bool:
    """A model that costs nothing is still allowed once a budget is exactly used up."""
    today, month = spent
    return today + cost > policy.daily_budget_usd or month + cost > policy.monthly_budget_usd


async def _check(session: AsyncSession, policy: AiPolicy, tokens: int, cost: Decimal) -> None:
    if not policy.enabled:
        raise LlmError(LlmErrorCode.AI_DISABLED, "The AI policy is disabled.")
    if tokens > policy.max_tokens_per_request:
        raise LlmError(
            LlmErrorCode.TOO_MANY_TOKENS, "The request is larger than the AI policy allows."
        )
    now = datetime.now(UTC)
    last_minute, running = (
        await session.execute(
            select(
                func.count().filter(AiUsageLog.created_at > now - timedelta(minutes=1)),
                func.count().filter(AiUsageLog.status == UsageStatus.PENDING),
            ).where(AiUsageLog.created_at > now - _STALE_AFTER)
        )
    ).one()
    if running >= policy.max_concurrent_requests:
        raise LlmError(
            LlmErrorCode.TOO_MANY_CONCURRENT_REQUESTS, "Too many AI requests are running."
        )
    if last_minute >= policy.max_requests_per_minute:
        raise LlmError(LlmErrorCode.TOO_MANY_REQUESTS, "Too many AI requests in one minute.")
    if over_budget(policy, await spent_usd(session), cost):
        raise LlmError(LlmErrorCode.BUDGET_EXCEEDED, "The AI budget would be exceeded.")


async def run_usage(session: AsyncSession, run_id: UUID) -> RunUsage:
    """Counts the attempts of dead processes too: a run that starts again pays no more."""
    calls, tokens = (
        await session.execute(
            select(
                func.count(),
                func.coalesce(func.sum(AiUsageLog.input_tokens + AiUsageLog.output_tokens), 0),
            ).where(AiUsageLog.agent_run_id == run_id)
        )
    ).one()
    return RunUsage(calls, tokens)


async def _check_run(session: AsyncSession, run: RunLimits) -> None:
    if (await run_usage(session, run.run_id)).calls >= run.max_calls:
        raise LlmError(LlmErrorCode.CALL_LIMIT_REACHED, "The agent run made all its model calls.")


async def reserve(
    session: AsyncSession,
    tokens: int,
    highest_cost: Decimal,
    run: RunLimits | None = None,
    **attempt: Any,
) -> UUID:
    """Must run in its own short transaction: the lock is held until the commit."""
    await session.execute(select(func.pg_advisory_xact_lock(_LOCK_ID)))
    await _check(session, await read_policy(session), tokens, highest_cost)
    if run is not None:
        await _check_run(session, run)
        attempt["agent_run_id"] = run.run_id
    statement = insert(AiUsageLog).values(
        status=UsageStatus.PENDING, estimated_cost_usd=highest_cost, **attempt
    )
    return (await session.execute(statement.returning(AiUsageLog.id))).scalar_one()


async def settle(session: AsyncSession, usage_id: UUID, status: UsageStatus, **result: Any) -> None:
    await session.execute(
        update(AiUsageLog).where(AiUsageLog.id == usage_id).values(status=status, **result)
    )
