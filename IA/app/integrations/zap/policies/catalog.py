"""Reads the stored policies together with the catalog of rules."""

from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.integrations.zap.enums import ZapRuleType
from app.integrations.zap.policies.compatibility import (
    Compatibility,
    configured_rules,
    evaluate,
)
from app.integrations.zap.policies.schemas import (
    ZapPoliciesQuery,
    ZapPolicyRuleOut,
    ZapPolicyRulesQuery,
)
from app.integrations.zap.tables import ZapRule, ZapScanPolicy, ZapSettings


@dataclass(frozen=True, slots=True)
class EvaluatedPolicy:
    row: ZapScanPolicy
    compatibility: Compatibility


async def _installed_rules(session: AsyncSession) -> dict[int, bool]:
    rows = await session.execute(
        select(ZapRule.plugin_id, func.bool_or(ZapRule.unavailable_at.is_(None)))
        .where(ZapRule.rule_type == ZapRuleType.ACTIVE)
        .group_by(ZapRule.plugin_id)
    )
    return {plugin_id: bool(present) for plugin_id, present in rows}


async def all_policies(session: AsyncSession) -> list[EvaluatedPolicy]:
    """A status depends on the rules and on the instance, so it is never stored.

    ZAP has a few dozen policies: they are read together.
    """
    settings = await session.get(ZapSettings, 1)
    installed = await _installed_rules(session)
    rows = await session.scalars(select(ZapScanPolicy).order_by(func.lower(ZapScanPolicy.name)))
    return [EvaluatedPolicy(row, evaluate(row, installed, settings)) for row in rows]


async def one_policy(session: AsyncSession, policy_id: UUID) -> EvaluatedPolicy:
    row = await session.get(ZapScanPolicy, policy_id)
    if row is None:
        raise not_found("ZAP scan policy")
    settings = await session.get(ZapSettings, 1)
    return EvaluatedPolicy(row, evaluate(row, await _installed_rules(session), settings))


def matching(policies: list[EvaluatedPolicy], query: ZapPoliciesQuery) -> list[EvaluatedPolicy]:
    words = (query.search or "").strip().casefold()
    return [
        policy
        for policy in policies
        if words in f"{policy.row.name}\n{policy.row.description or ''}".casefold()
        and query.source in {None, policy.row.source}
        and query.status in {None, policy.compatibility.status}
    ]


async def policy_rules(
    session: AsyncSession, policy_id: UUID, query: ZapPolicyRulesQuery
) -> list[ZapPolicyRuleOut]:
    row = await session.get(ZapScanPolicy, policy_id)
    if row is None:
        raise not_found("ZAP scan policy")
    rules = configured_rules(row)
    alerts: dict[int, list[ZapRule]] = {}
    for alert in await session.scalars(
        select(ZapRule)
        .where(
            ZapRule.rule_type == ZapRuleType.ACTIVE,
            ZapRule.plugin_id.in_([rule.plugin_id for rule in rules]),
        )
        .order_by(func.length(ZapRule.alert_ref), ZapRule.alert_ref)
    ):
        alerts.setdefault(alert.plugin_id, []).append(alert)

    words = (query.search or "").strip().casefold()
    found = [ZapPolicyRuleOut.of(rule, alerts.get(rule.plugin_id, [])) for rule in rules]
    return [
        rule
        for rule in found
        if words in f"{rule.plugin_id}\n{rule.name or ''}".casefold()
        and query.enabled in {None, rule.enabled}
        and query.available in {None, rule.available}
        and (query.risk is None or any(alert.risk == query.risk for alert in rule.alerts))
    ]


def page_of[T](items: Sequence[T], page: int, limit: int) -> Sequence[T]:
    return items[(page - 1) * limit : page * limit]
