import asyncio

import asyncpg
import pytest

from tests.integration.zap.conftest import ACTOR, DEAD
from tests.support.zap_stub import ZAP_KEY

READS = ("settings", "status", "version", "add-ons", "capabilities")


def fields(response) -> list[str]:
    assert response.status_code == 400, response.text
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    return [item["field"] for item in response.json()["error"]["details"]]


@pytest.mark.parametrize("path", READS)
async def test_a_service_token_is_required(client, path):
    assert (await client.get(f"/api/v1/zap/{path}")).status_code == 401


async def test_nothing_is_configured_at_first(call, data, zap):
    assert (await data("GET", "settings"))["configured"] is False
    assert (await data("GET", "status"))["status"] == "NOT_CONFIGURED"
    assert (await data("POST", "check"))["status"] == "NOT_CONFIGURED"
    assert (await data("GET", "version"))["version"] is None
    assert (await data("GET", "add-ons"))["addOns"] == []
    assert (await data("GET", "capabilities"))["capabilities"] == []
    for method, path, body in (
        ("PUT", "settings/api-key", {"apiKey": ZAP_KEY}),
        ("POST", "enable", None),
        ("POST", "disable", None),
    ):
        assert (await call(method, path, body)).status_code == 404
    assert zap.requests == []


async def test_the_api_key_is_encrypted_and_never_returned(
    call, configure, data, db, zap, caplog, capsys
):
    caplog.set_level("DEBUG")
    settings = await configure()
    assert settings["configured"] is True
    assert settings["createdBy"] == settings["updatedBy"] == ACTOR
    responses = [await call("GET", path) for path in READS]
    responses.append(await call("POST", "check"))
    responses.append(await call("PUT", "settings/api-key", {"apiKey": ZAP_KEY}))
    responses.append(await call("PUT", "settings", {"apiKey": ZAP_KEY}))
    # Refused with the key in the wrong place.
    responses.append(await call("PUT", "settings", {"baseUrl": f"{zap.url}/?apikey={ZAP_KEY}"}))
    for response in responses:
        assert ZAP_KEY not in response.text
        assert "ciphertext" not in response.text.lower()
    assert ZAP_KEY not in await db.fetchval("SELECT credential_ciphertext FROM zap_settings")
    assert ZAP_KEY not in caplog.text + capsys.readouterr().out
    # It was sent to ZAP, in a header.
    assert ZAP_KEY in {key for _, key in zap.requests}
    assert not any(ZAP_KEY in path for path, _ in zap.requests)


@pytest.mark.parametrize(
    "url",
    [
        "http://169.254.169.254",
        "http://localhost:0",
        "http://*/",
        "{zap}/JSON/core/action/shutdown/",
        "{zap}?x=1",
        "{zap}#x",
        "{zap}@evil.example.com",
        "http://user:pass@127.0.0.1:1",
        "http://a b:8080",
        "ftp://127.0.0.1:1",
        "file:///etc/passwd",
        "http://127.0.0.1:99999",
        "http://[broken",
        "not an address",
        "",
    ],
)
async def test_invalid_addresses_are_refused(call, zap, url):
    body = {"baseUrl": url.format(zap=zap.url), "apiKey": ZAP_KEY}
    assert fields(await call("PUT", "settings", body)) == ["baseUrl"]
    assert zap.requests == []


@pytest.mark.parametrize("address", ["http://192.0.2.10:8080", "https://zap.example"])
async def test_an_admin_can_set_an_address_without_environment_configuration(configure, address):
    assert (await configure(baseUrl=address))["baseUrl"] == address


async def test_the_address_is_normalised(configure, zap):
    assert (await configure(baseUrl=f"{zap.url.upper()}/"))["baseUrl"] == zap.url


@pytest.mark.parametrize("key", ["short", "with a space", "with-\nnewline", "é" * 12, "x" * 201])
async def test_the_key_must_fit_in_a_header(call, zap, key):
    body = {"baseUrl": zap.url, "apiKey": key}
    assert fields(await call("PUT", "settings", body)) == ["apiKey"]


@pytest.mark.parametrize("seconds", [0, 11])
async def test_the_timeout_is_bounded(call, zap, seconds):
    body = {"baseUrl": zap.url, "apiKey": ZAP_KEY, "timeoutSeconds": seconds}
    assert fields(await call("PUT", "settings", body)) == ["timeoutSeconds"]


async def test_a_new_address_needs_the_key_again(call, configure, data, zap):
    assert fields(await call("PUT", "settings", {"baseUrl": zap.url})) == ["apiKey"]
    await configure()
    assert (await data("POST", "check"))["status"] == "CONNECTED"
    # The same address keeps the key and what is known.
    changed = await data("PUT", "settings", {"baseUrl": zap.url, "timeoutSeconds": 9})
    assert changed["timeoutSeconds"] == 9
    assert (await data("GET", "status"))["status"] == "CONNECTED"

    assert fields(await call("PUT", "settings", {"baseUrl": DEAD})) == ["apiKey"]
    await configure(baseUrl=DEAD)
    status = await data("GET", "status")
    # Another address is another ZAP.
    assert (status["status"], status["version"], status["lastSuccessAt"]) == (None, None, None)
    assert (await data("GET", "add-ons"))["addOns"] == []


async def test_there_is_one_instance_even_under_a_race(configure, db):
    await asyncio.gather(*(configure(timeoutSeconds=n) for n in range(1, 6)))
    assert await db.fetchval("SELECT count(*) FROM zap_settings") == 1
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute(
            "INSERT INTO zap_settings (id, base_url, credential_ciphertext, timeout_seconds)"
            " VALUES (2, 'x', 'x', 5)"
        )
