"""Reads the version, the add-ons, the rules and the policies of a real ZAP, and changes nothing.

Runs only with ZAP_LIVE_URL and ZAP_LIVE_API_KEY.
"""

import os

import pytest
from pydantic import SecretStr

from app.integrations.zap.client import ZapClient
from app.integrations.zap.connection import check
from app.integrations.zap.enums import ZapCheckStatus, ZapRuleType
from app.integrations.zap.policies.discovery import configuration
from app.integrations.zap.policies.provenance import provenance_of
from app.integrations.zap.rules.documentation import download

URL = os.environ.get("ZAP_LIVE_URL", "")
KEY = os.environ.get("ZAP_LIVE_API_KEY", "")

pytestmark = pytest.mark.skipif(not (URL and KEY), reason="needs a real ZAP")


async def test_connects():
    result = await check(URL, SecretStr(KEY), 10)
    print(
        f"\n{result.status}, ZAP {result.version}, {result.latency_ms} ms,"
        f" {len(result.add_ons or [])} add-ons, key required: {result.api_key_required}"
    )
    assert result.status in {ZapCheckStatus.CONNECTED, ZapCheckStatus.DEGRADED}, result.message
    assert result.version
    assert result.add_ons


async def test_tells_a_wrong_key_from_an_outage():
    result = await check(URL, SecretStr("not-the-key"), 10)
    assert result.status is ZapCheckStatus.AUTHENTICATION_FAILED


async def test_reads_the_rules_and_their_documentation():
    async with ZapClient(URL, SecretStr(KEY), 10) as zap:
        rules = {kind: await zap.installed_rules(kind) for kind in ZapRuleType}
    plugin_ids = {rule.id for found in rules.values() for rule in found}
    documentation = await download(plugin_ids)
    counts = {kind.value: len(found) for kind, found in rules.items()}
    print(f"\n{counts}, {len(documentation.alerts)} documented alerts")
    assert len(plugin_ids) == sum(counts.values())
    assert len(documentation.alerts) > 100


async def test_reads_the_policies():
    async with ZapClient(URL, SecretStr(KEY), 10) as zap:
        add_ons = {add_on.id for add_on in await zap.installed_add_ons()}
        installed = {rule.id for rule in await zap.installed_rules(ZapRuleType.ACTIVE)}
        policies = {name: await zap.policy_rules(name) for name in await zap.policy_names()}
        again = {name: await zap.policy_rules(name) for name in policies}
    print()
    for name, rules in policies.items():
        source = provenance_of(name, add_ons)
        enabled = sum(rule.enabled for rule in rules)
        print(f"{name}: {enabled}/{len(rules)} enabled, {source.source} {source.source_name}")
        assert {rule.plugin_id for rule in rules} == installed
        assert configuration(rules) == configuration(again[name])
    assert policies
