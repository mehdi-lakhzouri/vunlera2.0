"""The imports of a real ZAP, and their attack, on an application of this machine. See "Live
tests" in the README.

Only with a ZAP that nobody uses, which a scan resets: ZAP_LIVE_URL, ZAP_LIVE_API_KEY, and
ZAP_LIVE_SEES, the name that this machine has for it.
"""

import json
import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from pydantic import SecretStr

from app.core.credentials import CredentialCipher
from app.integrations.zap.client import ZapClient
from app.integrations.zap.enums import ZapRuleType
from app.integrations.zap.policies.discovery import add_ons_hash, configuration
from app.modules.scans import runner
from tests.integration.scans.conftest import SCOPE
from tests.support.api_app import OPENAPI, WSDL, api_app

URL = os.environ.get("ZAP_LIVE_URL", "")
KEY = os.environ.get("ZAP_LIVE_API_KEY", "")
SEES = os.environ.get("ZAP_LIVE_SEES", "")
# Of the add-on OpenAPI.
SCRIPT = 100043

pytestmark = pytest.mark.skipif(not (URL and KEY and SEES), reason="needs a real ZAP")


@pytest.fixture
async def real_zap(db, settings):
    async with ZapClient(URL, SecretStr(KEY), 30) as zap:
        found = await zap.installed_add_ons()
        await db.execute(
            "UPDATE zap_settings SET base_url = $1, credential_ciphertext = $2,"
            " timeout_seconds = 10, add_ons = $3, policies_add_ons_hash = $4",
            URL,
            CredentialCipher(settings.credential_encryption_key).encrypt(SecretStr(KEY)),
            json.dumps([add_on.model_dump(mode="json") for add_on in found]),
            add_ons_hash({add_on.id: add_on.version for add_on in found}),
        )
        yield zap


@pytest.fixture
def shop():
    with api_app() as server:
        yield server


@pytest.fixture
def scan_shop(real_zap, shop, data, queue, app):
    """Scans it as the worker would, without a browser."""
    origin = f"http://{SEES}:{shop.server_port}"
    scope = SCOPE | {"baseUrl": origin, "allowedOrigins": [origin]}

    async def execute(content=None, policy=None, **choice):
        if content:
            body = {"id": str(uuid4()), "format": choice["format"], "fileName": "api"}
            file = await data("POST", "/api-descriptions", body | {"content": content})
            choice["descriptionId"] = file["id"]
        else:
            choice["address"] = origin + choice["address"]
        kind = {"type": "ACTIVE", "policyId": policy} if policy else {"type": "BASELINE"}
        body = {"id": str(uuid4()), "name": "API", "preset": "FAST"} | kind
        scan = (await data("POST", "", body | {"apiImport": choice}))["id"]
        await data("POST", f"/{scan}/validate", {"scope": scope})
        until = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        await data("POST", f"/{scan}/start", {"scope": scope, "authorizedUntil": until})
        await runner.run_scan(app.state.resources, queue.pop())
        ended = await data("GET", f"/{scan}")
        print(f"\n{ended['status']}, {ended['error']}, {ended['summary']['apiImport']}")
        print(sorted(set(shop.asked)))
        assert (ended["status"], ended["error"]) == ("COMPLETED", None)
        # The rule of the scripts of ZAP, which has none to run.
        assert ended["summary"]["warnings"] == (["ACTIVE_RULES_SKIPPED"] if policy else [])
        pages = (await data("GET", f"/{scan}/resources"))["items"]
        return ended["summary"]["apiImport"], {
            page["url"].removeprefix(origin) for page in pages if page["source"] == "API_IMPORT"
        }

    return execute


@pytest.mark.parametrize("how", [{"content": OPENAPI}, {"address": "/openapi.json"}])
async def test_reads_an_openapi_description(scan_shop, shop, how):
    counts, pages = await scan_shop(format="OPENAPI", **how)
    assert (counts["operations"], counts["leftOut"], counts["problem"]) == (2, 2, None)
    assert counts["requests"] >= 2
    assert "/items" in pages
    assert len([path for path in pages if path.startswith("/items/")]) == 1
    # Neither the writes nor what the scope excludes, by ZAP or by its spider.
    assert {method for method, _ in shop.asked} <= {"GET", "HEAD"}
    assert not any(path.startswith("/admin") for _, path in shop.asked)


async def test_writes_when_they_are_allowed(scan_shop, shop):
    counts, _ = await scan_shop(OPENAPI, format="OPENAPI", allowWrites=True)
    assert (counts["operations"], counts["leftOut"]) == (3, 1)
    assert ("POST", "/items") in shop.asked


async def test_calls_a_soap_service(scan_shop, shop):
    counts, pages = await scan_shop(WSDL, format="SOAP", allowWrites=True)
    assert (counts["operations"], counts["problem"]) == (1, None)
    assert ("POST", "/soap") in shop.asked
    assert "/soap" in pages


async def test_calls_a_graphql_api(scan_shop, shop):
    counts, pages = await scan_shop(address="/graphql", format="GRAPHQL", allowWrites=True)
    assert (counts["operations"], counts["problem"]) == (None, None)
    # More than the question about its schema.
    assert counts["requests"] > 1
    assert len([asked for asked in shop.asked if asked[1] == "/graphql"]) > 1
    assert any(path.startswith("/graphql") for path in pages)


@pytest.fixture
async def api_policy(real_zap, db):
    """The one that ZAP makes for APIs, as it was before ZAP restarted: without the rule that
    ZAP then adds to its policies.
    """
    for rule in await real_zap.installed_rules(ZapRuleType.ACTIVE):
        await db.execute(
            "INSERT INTO zap_rules (plugin_id, alert_ref, rule_type, plugin_name, name, maturity,"
            " zap_version, last_synced_at, created_at, updated_at)"
            " VALUES ($1, $2, 'ACTIVE', $3, $3, $4, '2.17.1', now(), now(), now())"
            " ON CONFLICT DO NOTHING",
            rule.id,
            str(rule.id),
            rule.name,
            rule.status,
        )
    rules = [rule for rule in await real_zap.policy_rules("API") if rule.plugin_id != SCRIPT]
    content, digest = configuration(rules)
    return await db.fetchval(
        "INSERT INTO zap_scan_policies (name, source, rules_config, configuration_hash,"
        " zap_version, last_synced_at, created_at, updated_at)"
        " VALUES ('API', 'UNKNOWN', $1, $2, '2.17.1', now(), now(), now()) RETURNING id::text",
        json.dumps(content),
        digest,
    )


async def test_attacks_what_it_imported(scan_shop, shop, api_policy):
    await scan_shop(OPENAPI, policy=api_policy, format="OPENAPI")
    attacked = {path for _, path in shop.asked if path.startswith("/items/")} - {"/items/1"}
    print(f"{len(shop.asked)} requests, {len(attacked)} other values of the identifier")
    assert attacked
    assert not any(path.startswith("/admin") for _, path in shop.asked)
