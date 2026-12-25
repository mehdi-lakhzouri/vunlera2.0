"""Reads the active scan policies of ZAP, and changes none."""

import hashlib
import json
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.integrations.zap.client import PolicyRule
from app.integrations.zap.connection import open_zap
from app.integrations.zap.session import OWN_PREFIX
from app.integrations.zap.tables import ZapSettings


@dataclass(frozen=True, slots=True)
class Discovery:
    version: str
    # Their versions, by identifier.
    add_ons: dict[str, str]
    policies: dict[str, list[PolicyRule]]


async def discover(row: ZapSettings, cipher: CredentialCipher, settings: Settings) -> Discovery:
    async with open_zap(row, cipher, settings) as zap:
        await zap.ping()
        return Discovery(
            version=await zap.version(),
            add_ons={add_on.id: add_on.version for add_on in await zap.installed_add_ons()},
            # One after the other: ZAP loads each policy from its file.
            policies={
                name: await zap.policy_rules(name)
                for name in await zap.policy_names()
                # That of a running scan, which goes away with it.
                if not name.startswith(OWN_PREFIX)
            },
        )


def _hash(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def configuration(rules: list[PolicyRule]) -> tuple[list[dict[str, Any]], str]:
    """What is stored, and its hash. The order in which ZAP answers does not count."""
    by_plugin = {rule.plugin_id: rule.model_dump(mode="json") for rule in rules}
    content = [
        rule | {"dependencies": sorted(rule["dependencies"])}
        for _, rule in sorted(by_plugin.items())
    ]
    return content, _hash(content)


def add_ons_hash(versions: Mapping[str, str]) -> str:
    return _hash(dict(versions))
