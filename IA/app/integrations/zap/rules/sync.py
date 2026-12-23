"""Makes `zap_rules` match the rules installed in ZAP, or changes nothing.

ZAP tells which rules exist; the official documentation describes them. Both are read
first, without a transaction. One transaction then writes everything.
"""

import asyncio
from collections import Counter
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from redis.exceptions import LockError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.core.exceptions import conflict, not_found
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.client import InstalledRule, ZapClient, ZapError
from app.integrations.zap.connection import api_key_of, same_instance
from app.integrations.zap.enums import ZapRuleType
from app.integrations.zap.rules.documentation import (
    SITE,
    Documentation,
    DocumentationError,
    download,
)
from app.integrations.zap.tables import ZapRule, ZapSettings

logger = get_logger(__name__)

# Below REQUEST_TIMEOUT_SECONDS, to record the failure and explain it.
_MAX_SECONDS = 25
_LOCK_SECONDS = 60


@dataclass(frozen=True, slots=True)
class Installation:
    version: str
    add_ons: dict[str, str]
    rules: dict[ZapRuleType, list[InstalledRule]]

    @property
    def plugin_ids(self) -> set[int]:
        return {rule.id for rules in self.rules.values() for rule in rules}


@dataclass(frozen=True, slots=True)
class FoundRule:
    content: dict[str, Any]
    # Where it was found. A change here is not a change of the rule.
    origin: dict[str, Any]


def catalog(zap: Installation, documentation: Documentation) -> dict[str, FoundRule]:
    """By alert reference, so none can appear twice."""
    documented: dict[int, list[str]] = {}
    for alert_ref in documentation.alerts:
        documented.setdefault(int(alert_ref.partition("-")[0]), []).append(alert_ref)

    found: dict[str, FoundRule] = {}
    for rule_type, rules in zap.rules.items():
        for rule in rules:
            for alert_ref in documented.get(rule.id, [str(rule.id)]):
                alert = documentation.alerts.get(alert_ref)
                # The documentation can be ahead of ZAP and name an add-on it lacks.
                add_on = alert.add_on_id if alert and alert.add_on_id in zap.add_ons else None
                found[alert_ref] = FoundRule(
                    content={
                        "plugin_id": rule.id,
                        "rule_type": rule_type,
                        "plugin_name": rule.name,
                        "name": alert.title if alert else rule.name,
                        "maturity": rule.status,
                        "description": alert and alert.description,
                        "solution": alert and alert.solution,
                        "risk": alert and alert.risk,
                        "cwe_id": (alert and alert.cwe_id) or rule.cwe_id,
                        "wasc_id": (alert and alert.wasc_id) or rule.wasc_id,
                        "reference_urls": alert.reference_urls if alert else [],
                        "tags": alert.tags if alert else [],
                        "add_on_id": add_on,
                        "documentation_url": f"{SITE}/docs/alerts/{alert_ref}/" if alert else None,
                        "help_url": alert and alert.help_url,
                    },
                    origin={
                        "documentation_version": documentation.version if alert else None,
                        "zap_version": zap.version,
                        "add_on_version": zap.add_ons[add_on] if add_on else None,
                    },
                )
    return found


async def _read_zap(row: ZapSettings, cipher: CredentialCipher, settings: Settings) -> Installation:
    api_key = api_key_of(row, cipher, settings)
    async with ZapClient(row.base_url, api_key, row.timeout_seconds) as zap:
        await zap.ping()
        return Installation(
            version=await zap.version(),
            add_ons={add_on.id: add_on.version for add_on in await zap.installed_add_ons()},
            rules={kind: await zap.installed_rules(kind) for kind in ZapRuleType},
        )


async def _write(session: AsyncSession, found: dict[str, FoundRule], now: datetime) -> Counter[str]:
    known = {row.alert_ref: row for row in await session.scalars(select(ZapRule))}
    changes: Counter[str] = Counter()
    for alert_ref, rule in found.items():
        row = known.get(alert_ref)
        if row is None:
            row = ZapRule(alert_ref=alert_ref, created_at=now, updated_at=now, **rule.content)
            session.add(row)
            changes["added"] += 1
        elif not row.available or any(
            getattr(row, name) != value for name, value in rule.content.items()
        ):
            for name, value in rule.content.items():
                setattr(row, name, value)
            row.unavailable_at = None
            row.updated_at = now
            changes["modified"] += 1
        for name, value in rule.origin.items():
            setattr(row, name, value)
        row.last_synced_at = now
    for alert_ref, row in known.items():
        if alert_ref not in found and row.available:
            row.unavailable_at = row.updated_at = now
            changes["unavailable"] += 1
    return changes


async def _find_settings(resources: Resources) -> ZapSettings:
    async with resources.database.sessions() as session:
        row = await session.get(ZapSettings, 1)
    if row is None:
        raise not_found("ZAP configuration")
    if not row.enabled:
        raise conflict("ZAP is disabled.")
    return row


async def _sync(resources: Resources, cipher: CredentialCipher) -> ZapSettings:
    row = await _find_settings(resources)
    error: str | None = None
    zap: Installation | None = None
    documentation: Documentation | None = None
    try:
        async with asyncio.timeout(_MAX_SECONDS):
            zap = await _read_zap(row, cipher, resources.settings)
            documentation = await download(zap.plugin_ids)
    except (ZapError, DocumentationError) as failure:
        error = str(failure)
    except TimeoutError:
        error = "ZAP or its documentation took too long to answer."

    now = datetime.now(UTC)
    changes: Counter[str] = Counter()
    async with resources.database.sessions.begin() as session:
        current = await session.get(ZapSettings, 1, with_for_update=True)
        if current is None or not same_instance(current, row):
            raise conflict("The ZAP settings changed during the synchronization. Start it again.")
        current.rules_sync_attempted_at = now
        current.rules_sync_error = error
        if zap and documentation:
            changes = await _write(session, catalog(zap, documentation), now)
            current.rules_synced_at = now
            current.rules_added = changes["added"]
            current.rules_modified = changes["modified"]
            current.rules_unavailable = changes["unavailable"]
            current.rules_zap_version = zap.version
            current.rules_documentation_version = documentation.version
    if error:
        logger.warning(
            "ZAP rules not synchronized", event_type="zap.rules_sync_failed", reason=error
        )
    else:
        logger.info(
            "ZAP rules synchronized",
            event_type="zap.rules_synced",
            added=changes["added"],
            modified=changes["modified"],
            unavailable=changes["unavailable"],
        )
    return current


async def sync_rules(resources: Resources, cipher: CredentialCipher) -> ZapSettings:
    """One at a time. A failure is recorded, and returned like a success."""
    lock = resources.redis.lock(
        f"{resources.settings.redis_key_prefix}zap-rules-sync", timeout=_LOCK_SECONDS
    )
    if not await lock.acquire(blocking=False):
        raise conflict("A synchronization is already running.")
    try:
        return await _sync(resources, cipher)
    finally:
        with suppress(LockError):
            await lock.release()
