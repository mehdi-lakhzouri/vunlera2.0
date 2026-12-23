"""Makes `zap_scan_policies` match the policies of ZAP, or changes nothing."""

import asyncio
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credentials import CredentialCipher
from app.core.exceptions import conflict
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.client import ZapError
from app.integrations.zap.policies.discovery import (
    Discovery,
    add_ons_hash,
    configuration,
    discover,
)
from app.integrations.zap.policies.provenance import provenance_of
from app.integrations.zap.synchronization import (
    MAX_SECONDS,
    lock_settings,
    one_at_a_time,
    usable_settings,
)
from app.integrations.zap.tables import ZapScanPolicy, ZapSettings

logger = get_logger(__name__)


def _contents(zap: Discovery) -> dict[str, dict[str, Any]]:
    """By name: what makes a policy modified when it differs."""
    contents: dict[str, dict[str, Any]] = {}
    for name, rules in zap.policies.items():
        provenance = provenance_of(name, zap.add_ons)
        rules_config, configuration_hash = configuration(rules)
        contents[name] = {
            "description": provenance.description,
            "source": provenance.source,
            "source_name": provenance.source_name,
            "rules_config": rules_config,
            "configuration_hash": configuration_hash,
        }
    return contents


async def _write(session: AsyncSession, zap: Discovery, now: datetime) -> Counter[str]:
    known = {row.name: row for row in await session.scalars(select(ZapScanPolicy))}
    changes: Counter[str] = Counter()
    for name, content in _contents(zap).items():
        row = known.get(name)
        if row is None:
            row = ZapScanPolicy(name=name, created_at=now, updated_at=now, **content)
            session.add(row)
            changes["added"] += 1
        elif row.unavailable_at or any(
            getattr(row, field) != value for field, value in content.items()
        ):
            for field, value in content.items():
                setattr(row, field, value)
            row.unavailable_at = None
            row.updated_at = now
            changes["modified"] += 1
        row.zap_version = zap.version
        row.last_synced_at = now
    for name, row in known.items():
        if name not in zap.policies and row.unavailable_at is None:
            row.unavailable_at = row.updated_at = now
            changes["unavailable"] += 1
    return changes


async def _sync(resources: Resources, cipher: CredentialCipher) -> ZapSettings:
    row = await usable_settings(resources)
    if row.rules_synced_at is None:
        # Every rule of every policy would look missing.
        raise conflict("Synchronize the rules of this ZAP first.")
    error: str | None = None
    zap: Discovery | None = None
    try:
        async with asyncio.timeout(MAX_SECONDS):
            zap = await discover(row, cipher, resources.settings)
    except ZapError as failure:
        error = failure.message
    except TimeoutError:
        error = "ZAP took too long to answer."

    now = datetime.now(UTC)
    changes: Counter[str] = Counter()
    async with resources.database.sessions.begin() as session:
        current = await lock_settings(session, row)
        current.policies_sync_attempted_at = now
        current.policies_sync_error = error
        if zap:
            changes = await _write(session, zap, now)
            current.policies_synced_at = now
            current.policies_added = changes["added"]
            current.policies_modified = changes["modified"]
            current.policies_unavailable = changes["unavailable"]
            current.policies_zap_version = zap.version
            current.policies_add_ons_hash = add_ons_hash(zap.add_ons)
    if error:
        logger.warning(
            "ZAP policies not synchronized", event_type="zap.policies_sync_failed", reason=error
        )
    else:
        logger.info(
            "ZAP policies synchronized",
            event_type="zap.policies_synced",
            added=changes["added"],
            modified=changes["modified"],
            unavailable=changes["unavailable"],
        )
    return current


async def sync_policies(resources: Resources, cipher: CredentialCipher) -> ZapSettings:
    """One at a time. A failure is recorded, and returned like a success."""
    async with one_at_a_time(resources, "policies"):
        return await _sync(resources, cipher)
