import asyncio

import pytest

from app.core.config import load_settings
from app.core.credentials import CredentialCipher
from app.core.database import Database
from app.integrations.zap.connection import check_and_store
from tests.integration.zap.conftest import DEAD
from tests.support.zap_stub import ESSENTIAL, ZAP_KEY, add_on

VERSION = "/JSON/core/view/version/"
ADD_ONS = "/JSON/autoupdate/view/installedAddons/"
MARKETPLACE = "/JSON/autoupdate/view/marketplaceAddons/"
OTHER_ENCRYPTION_KEY = "b3RoZXItdGVzdC1rZXktb2YtdGhpcnR5LXR3by1ieXQ="


async def test_connected(configure, data):
    await configure()
    assert (await data("GET", "status"))["status"] is None
    status = await data("POST", "check")
    assert status["status"] == "CONNECTED"
    assert status["version"] == "2.17.1"
    assert status["message"] is None
    assert status["latencyMs"] >= 0
    assert status["apiKeyRequired"] is True
    assert status["stale"] is False
    assert status["lastSuccessAt"] == status["lastCheckedAt"]
    assert status["lastFailureAt"] is None
    assert await data("GET", "status") == status

    assert (await data("GET", "version"))["version"] == "2.17.1"
    add_ons = await data("GET", "add-ons")
    assert [item["id"] for item in add_ons["addOns"]] == sorted([*ESSENTIAL, "openapi"])
    # Only what is useful is kept: no path of the server, no HTML.
    assert set(add_ons["addOns"][0]) == {"id", "name", "version", "status"}


async def test_only_views_are_called(configure, data, zap):
    await configure()
    await data("POST", "check")
    assert zap.requests == [
        ("/", None),
        (VERSION, ZAP_KEY),
        (VERSION, None),
        (ADD_ONS, ZAP_KEY),
        (MARKETPLACE, ZAP_KEY),
        (MARKETPLACE.replace("marketplace", "updated"), ZAP_KEY),
    ]


async def test_a_wrong_key_is_not_an_outage(configure, data, zap):
    await configure(apiKey="another-key")
    status = await data("POST", "check")
    assert status["status"] == "AUTHENTICATION_FAILED"
    assert status["lastFailureAt"] == status["lastCheckedAt"]

    await data("PUT", "settings/api-key", {"apiKey": ZAP_KEY})
    assert (await data("GET", "status"))["status"] is None
    assert (await data("POST", "check"))["status"] == "CONNECTED"


@pytest.mark.parametrize(
    ("path", "fault", "expected"),
    [
        # ZAP hangs up on every request of an address that it does not allow.
        ("/", {"close": True}, "UNREACHABLE"),
        ("/", {"delay": 1.5}, "TIMEOUT"),
        (VERSION, {"delay": 1.5}, "TIMEOUT"),
        (VERSION, {"status": 400, "body": '{"code":"bad_api_key"}'}, "AUTHENTICATION_FAILED"),
        (VERSION, {"status": 403, "body": "<html>"}, "AUTHENTICATION_FAILED"),
        (VERSION, {"status": 500}, "UNKNOWN_ERROR"),
        (VERSION, {"body": "<html>"}, "UNKNOWN_ERROR"),
        (VERSION, {"body": '{"version": null}'}, "UNKNOWN_ERROR"),
        (VERSION, {"body": "x" * 6_000_000}, "UNKNOWN_ERROR"),
        (ADD_ONS, {"delay": 1.5}, "DEGRADED"),
        (ADD_ONS, {"status": 500}, "DEGRADED"),
        (ADD_ONS, {"body": '{"installedAddons": 3}'}, "DEGRADED"),
    ],
)
async def test_failures(configure, data, zap, path, fault, expected):
    zap.faults[path] = fault
    await configure(timeoutSeconds=1)
    status = await data("POST", "check")
    assert status["status"] == expected
    assert status["message"]
    assert zap.url not in status["message"]


async def test_unreachable(configure, data):
    await configure(baseUrl=DEAD)
    assert (await data("POST", "check"))["status"] == "UNREACHABLE"


async def test_a_redirection_never_gets_the_key(configure, data, zap):
    zap.faults[VERSION] = {"status": 302, "headers": {"Location": f"{zap.url}/elsewhere"}}
    await configure()
    assert (await data("POST", "check"))["status"] == "UNKNOWN_ERROR"
    assert "/elsewhere" not in [path for path, _ in zap.requests]


async def test_a_proxy_of_the_environment_is_ignored(configure, data, monkeypatch):
    monkeypatch.setenv("HTTP_PROXY", DEAD)
    monkeypatch.setenv("ALL_PROXY", DEAD)
    await configure()
    assert (await data("POST", "check"))["status"] == "CONNECTED"


async def test_an_open_zap_is_reported(configure, data, zap):
    zap.requires_key = False
    await configure()
    status = await data("POST", "check")
    assert (status["status"], status["apiKeyRequired"]) == ("CONNECTED", False)


async def test_missing_add_ons(configure, data, zap):
    zap.add_ons = [add_on("spider"), add_on("pscan"), add_on("spiderAjax")]
    await configure()
    status = await data("POST", "check")
    assert status["status"] == "DEGRADED"
    assert "pscanrules" in status["message"]
    assert "ascanrules" in status["message"]
    assert status["stale"] is False
    found = {c["name"]: c for c in (await data("GET", "capabilities"))["capabilities"]}
    assert found["TRADITIONAL_SPIDER"]["available"] is True
    assert found["PASSIVE_SCAN"] == {
        "name": "PASSIVE_SCAN",
        "available": False,
        "missingAddOns": ["pscanrules"],
    }
    assert found["AJAX_SPIDER"]["missingAddOns"] == ["selenium"]


async def test_the_last_inventory_survives_a_failure(configure, data, zap):
    await configure(timeoutSeconds=1)
    first = await data("POST", "add-ons/refresh")
    assert (first["status"], first["stale"]) == ("CONNECTED", False)

    zap.faults["/"] = {"close": True}
    second = await data("POST", "add-ons/refresh")
    assert (second["status"], second["stale"]) == ("UNREACHABLE", True)
    assert second["addOns"] == first["addOns"]
    assert second["retrievedAt"] == first["retrievedAt"]
    status = await data("GET", "status")
    assert (status["version"], status["stale"]) == ("2.17.1", True)
    assert status["lastSuccessAt"] < status["lastFailureAt"]
    assert (await data("GET", "version"))["stale"] is True
    assert (await data("GET", "capabilities"))["stale"] is True

    # ZAP is back with another version, but its add-ons cannot be read.
    zap.faults = {ADD_ONS: {"status": 500}}
    zap.version = "2.18.0"
    third = await data("POST", "add-ons/refresh")
    assert (third["status"], third["stale"]) == ("DEGRADED", True)
    assert third["addOns"] == first["addOns"]
    version = await data("GET", "version")
    assert (version["version"], version["stale"]) == ("2.18.0", False)


async def test_nobody_is_called_while_disabled(configure, data, zap):
    await configure()
    await data("POST", "check")
    zap.requests.clear()
    assert (await data("POST", "disable"))["enabled"] is False
    for method, path in (("POST", "check"), ("POST", "add-ons/refresh"), ("GET", "status")):
        assert (await data(method, path))["status"] == "DISABLED"
    assert zap.requests == []
    assert (await data("GET", "add-ons"))["stale"] is True
    assert (await data("POST", "enable"))["enabled"] is True
    # The previous result is too old to be shown.
    assert (await data("GET", "status"))["status"] is None


async def test_a_result_for_other_settings_is_dropped(configure, data, zap):
    await configure()
    zap.faults[VERSION] = {"delay": 0.5}
    checking = asyncio.create_task(data("POST", "check"))
    await asyncio.sleep(0.2)
    await data("PUT", "settings/api-key", {"apiKey": "another-key"})
    assert (await checking)["status"] is None
    assert (await data("GET", "status"))["status"] is None


@pytest.mark.parametrize(
    ("override", "expected"),
    [
        (
            {"app_env": "production", "redis_url": "redis://:SafeTestPassword@localhost:6379/15"},
            "UNREACHABLE",
        ),
        ({"credential_encryption_key": OTHER_ENCRYPTION_KEY}, "AUTHENTICATION_FAILED"),
    ],
)
async def test_the_environment_may_change_after_the_configuration(
    configure, zap, override, expected
):
    await configure()
    settings = load_settings(**override)
    database = Database(settings)
    try:
        cipher = CredentialCipher(settings.credential_encryption_key)
        row = await check_and_store(database, cipher, settings)
    finally:
        await database.close()
    assert row is not None
    assert row.last_status == expected
    assert zap.requests == []
