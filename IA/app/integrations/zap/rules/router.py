"""The catalog of scan rules. backend-next decides who reads it and who refreshes it."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.core.credentials import CipherDep
from app.core.database import SessionDep
from app.core.exceptions import not_found
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.integrations.zap.rules.schemas import (
    ZapRiskCount,
    ZapRuleAddOnCount,
    ZapRuleListItemOut,
    ZapRuleOut,
    ZapRulePageOut,
    ZapRulesQuery,
    ZapRulesSyncOut,
    ZapRuleStatsOut,
    ZapRuleTypeCount,
)
from app.integrations.zap.rules.sync import sync_rules
from app.integrations.zap.tables import ZapRule, ZapSettings

router = APIRouter(prefix="/zap/rules", tags=["OWASP ZAP rules"])

_AVAILABLE = ZapRule.unavailable_at.is_(None)


@router.get("", summary="Search the rules. One entry per alert.")
async def list_rules(
    query: Annotated[ZapRulesQuery, Query()], session: SessionDep
) -> ApiResponse[ZapRulePageOut]:
    rules = select(ZapRule)
    if query.search and (words := query.search.strip()):
        columns = (ZapRule.name, ZapRule.plugin_name, ZapRule.alert_ref)
        rules = rules.where(or_(*(c.icontains(words, autoescape=True) for c in columns)))
    if query.available is not None:
        rules = rules.where(_AVAILABLE if query.available else ~_AVAILABLE)
    for column, value in (
        (ZapRule.rule_type, query.type),
        (ZapRule.risk, query.risk),
        (ZapRule.cwe_id, query.cwe),
        (ZapRule.add_on_id, query.add_on),
    ):
        if value is not None:
            rules = rules.where(column == value)

    total = await session.scalar(select(func.count()).select_from(rules.subquery()))
    page = await session.scalars(
        # 10038-2 before 10038-10.
        rules.order_by(ZapRule.plugin_id, func.length(ZapRule.alert_ref), ZapRule.alert_ref)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    items = [ZapRuleListItemOut.model_validate(rule) for rule in page]
    return success(ZapRulePageOut(items=items, total=total or 0))


async def _count_by(
    session: AsyncSession, column: InstrumentedAttribute[Any]
) -> list[tuple[Any, int]]:
    count = func.count()
    rows = await session.execute(
        select(column, count).where(_AVAILABLE).group_by(column).order_by(count.desc(), column)
    )
    return [(value, number) for value, number in rows]


@router.get("/stats", summary="Counts by type, risk and add-on.")
async def get_stats(session: SessionDep) -> ApiResponse[ZapRuleStatsOut]:
    count = func.count()
    totals = await session.execute(
        select(
            count.label("total"),
            count.filter(_AVAILABLE).label("available"),
            count.filter(~_AVAILABLE).label("unavailable"),
            func.count(ZapRule.plugin_id.distinct()).filter(_AVAILABLE).label("plugins"),
            count.filter(_AVAILABLE, ZapRule.documentation_url.is_(None)).label("undocumented"),
        )
    )
    return success(
        ZapRuleStatsOut(
            **totals.mappings().one(),
            by_type=[
                ZapRuleTypeCount(type=value, count=number)
                for value, number in await _count_by(session, ZapRule.rule_type)
            ],
            by_risk=[
                ZapRiskCount(risk=value, count=number)
                for value, number in await _count_by(session, ZapRule.risk)
            ],
            by_add_on=[
                ZapRuleAddOnCount(add_on_id=value, count=number)
                for value, number in await _count_by(session, ZapRule.add_on_id)
            ],
        )
    )


@router.get("/sync-status", summary="Result of the last synchronization. Calls nobody.")
async def get_sync_status(session: SessionDep) -> ApiResponse[ZapRulesSyncOut]:
    return success(ZapRulesSyncOut.of(await session.get(ZapSettings, 1)))


@router.post("/sync", summary="Read the rules of ZAP and their documentation again.")
async def sync(resources: ResourcesDep, cipher: CipherDep) -> ApiResponse[ZapRulesSyncOut]:
    return success(ZapRulesSyncOut.of(await sync_rules(resources, cipher)))


@router.get("/{rule_id}", summary="One rule, with its description and its solution.")
async def get_rule(rule_id: UUID, session: SessionDep) -> ApiResponse[ZapRuleOut]:
    rule = await session.get(ZapRule, rule_id)
    if rule is None:
        raise not_found("ZAP rule")
    return success(ZapRuleOut.model_validate(rule))
