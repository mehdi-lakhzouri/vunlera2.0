"""The catalog of active scan policies. backend-next decides who reads and refreshes it."""

from collections import Counter
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.core.credentials import CipherDep
from app.core.database import SessionDep
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.integrations.zap.enums import ZapPolicySource, ZapPolicyStatus
from app.integrations.zap.policies.catalog import (
    all_policies,
    matching,
    one_policy,
    page_of,
    policy_rules,
)
from app.integrations.zap.policies.schemas import (
    ZapPoliciesQuery,
    ZapPoliciesSyncOut,
    ZapPolicyCompatibilityOut,
    ZapPolicyListItemOut,
    ZapPolicyOut,
    ZapPolicyPageOut,
    ZapPolicyRulePageOut,
    ZapPolicyRulesQuery,
    ZapPolicySourceCount,
    ZapPolicyStatsOut,
    ZapPolicyStatusCount,
)
from app.integrations.zap.policies.sync import sync_policies
from app.integrations.zap.tables import ZapSettings

router = APIRouter(prefix="/zap/policies", tags=["OWASP ZAP policies"])


@router.get("", summary="Search the active scan policies.")
async def list_policies(
    query: Annotated[ZapPoliciesQuery, Query()], session: SessionDep
) -> ApiResponse[ZapPolicyPageOut]:
    found = matching(await all_policies(session), query)
    items = [
        ZapPolicyListItemOut.of(policy.row, policy.compatibility)
        for policy in page_of(found, query.page, query.limit)
    ]
    return success(ZapPolicyPageOut(items=items, total=len(found)))


@router.get("/stats", summary="Counts by status and source.")
async def get_stats(session: SessionDep) -> ApiResponse[ZapPolicyStatsOut]:
    policies = await all_policies(session)
    statuses = Counter(policy.compatibility.status for policy in policies)
    sources = Counter(policy.row.source for policy in policies)
    return success(
        ZapPolicyStatsOut(
            total=len(policies),
            by_status=[
                ZapPolicyStatusCount(status=status, count=statuses[status])
                for status in ZapPolicyStatus
            ],
            by_source=[
                ZapPolicySourceCount(source=source, count=sources[source])
                for source in ZapPolicySource
            ],
        )
    )


@router.get("/sync-status", summary="Result of the last synchronization. Calls nobody.")
async def get_sync_status(session: SessionDep) -> ApiResponse[ZapPoliciesSyncOut]:
    return success(ZapPoliciesSyncOut.of(await session.get(ZapSettings, 1)))


@router.post("/sync", summary="Read the policies of ZAP again. Changes none.")
async def sync(resources: ResourcesDep, cipher: CipherDep) -> ApiResponse[ZapPoliciesSyncOut]:
    return success(ZapPoliciesSyncOut.of(await sync_policies(resources, cipher)))


@router.get("/{policy_id}", summary="One policy.")
async def get_policy(policy_id: UUID, session: SessionDep) -> ApiResponse[ZapPolicyOut]:
    policy = await one_policy(session, policy_id)
    return success(ZapPolicyOut.of(policy.row, policy.compatibility))


@router.get("/{policy_id}/rules", summary="How a policy sets each active rule.")
async def list_policy_rules(
    policy_id: UUID, query: Annotated[ZapPolicyRulesQuery, Query()], session: SessionDep
) -> ApiResponse[ZapPolicyRulePageOut]:
    found = await policy_rules(session, policy_id, query)
    items = list(page_of(found, query.page, query.limit))
    return success(ZapPolicyRulePageOut(items=items, total=len(found)))


@router.get("/{policy_id}/compatibility", summary="Whether the policy is current and can run.")
async def get_compatibility(
    policy_id: UUID, session: SessionDep
) -> ApiResponse[ZapPolicyCompatibilityOut]:
    policy = await one_policy(session, policy_id)
    settings = await session.get(ZapSettings, 1)
    return success(ZapPolicyCompatibilityOut.of(policy.row, policy.compatibility, settings))
