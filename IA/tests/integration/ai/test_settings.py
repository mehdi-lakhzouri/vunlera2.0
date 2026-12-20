from uuid import uuid4

import pytest

from tests.integration.ai.conftest import ACTOR, API_KEY


def fields(response) -> list[str]:
    assert response.status_code == 400, response.text
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    return [item["field"] for item in response.json()["error"]["details"]]


@pytest.mark.parametrize("path", ["providers", "models", "profiles", "policy", "usage"])
async def test_a_service_token_is_required(client, path):
    assert (await client.get(f"/api/v1/ai/{path}")).status_code == 401


async def test_the_api_key_is_encrypted_and_never_returned(call, db, add_provider, caplog):
    caplog.set_level("DEBUG")
    provider = await add_provider()
    assert provider["status"] == "UNTESTED"
    assert provider["createdBy"] == ACTOR
    patched = await call("PATCH", f"providers/{provider['id']}", {"apiKey": API_KEY + "-new"})
    listed = await call("GET", "providers")
    refused = await call("POST", "providers", {"apiKey": API_KEY})
    for response in (patched, listed, refused):
        assert API_KEY not in response.text
        assert "credential" not in response.text.lower()
    stored = await db.fetchval("SELECT credential_ciphertext FROM ai_providers")
    assert API_KEY not in stored
    assert "http.request" in caplog.text
    assert API_KEY not in caplog.text


async def test_two_providers_cannot_share_a_name(call, add_provider):
    provider = await add_provider()
    body = {"id": str(uuid4()), "name": "Main", "providerType": "XAI", "apiKey": API_KEY}
    assert (await call("POST", "providers", body)).status_code == 409
    assert (await call("PATCH", f"providers/{uuid4()}", {"name": "x"})).status_code == 404
    assert fields(await call("PATCH", f"providers/{provider['id']}", {"name": None})) == ["body"]


@pytest.mark.parametrize(
    "url",
    [
        "http://api.example.com/v1",
        "http://169.254.169.254/latest",
        "ftp://example.com",
        "https://user:pass@example.com",
        "https://example.com/?key=1",
        "https://[broken",
        "not an address",
    ],
)
async def test_the_api_key_only_goes_to_a_safe_address(call, url):
    body = {"id": str(uuid4()), "name": "x", "providerType": "OPENAI", "apiKey": API_KEY}
    assert fields(await call("POST", "providers", body | {"baseUrl": url})) == ["baseUrl"]


async def test_a_new_address_needs_the_key_again(call, add_provider):
    path = f"providers/{(await add_provider())['id']}"
    body = {"baseUrl": "https://elsewhere.example.com"}
    assert fields(await call("PATCH", path, body)) == ["apiKey"]
    assert (await call("PATCH", path, body | {"apiKey": API_KEY})).status_code == 200
    assert (await call("PATCH", path, {"enabled": False})).json()["data"]["enabled"] is False


async def test_the_catalog_completes_a_known_model(call, add_provider):
    provider = await add_provider()
    body = {
        "id": str(uuid4()),
        "providerId": provider["id"],
        "modelIdentifier": "gpt-4.1",
        "displayName": "GPT-4.1",
        "inputCostPerMillion": 9.5,
    }
    response = await call("POST", "models", body)
    assert response.status_code == 201, response.text
    model = response.json()["data"]
    assert model["contextWindow"] > 100_000
    assert model["outputCostPerMillion"] > 0
    assert model["inputCostPerMillion"] == 9.5
    assert model["capabilities"]["structuredOutputs"] is True
    assert (await call("POST", "models", body | {"id": str(uuid4())})).status_code == 409

    unknown = body | {"id": str(uuid4()), "modelIdentifier": "unheard-of"}
    assert fields(await call("POST", "models", unknown)) == ["contextWindow"]
    embedding = body | {"id": str(uuid4()), "modelIdentifier": "text-embedding-3-small"}
    assert fields(await call("POST", "models", embedding)) == ["modelType"]


async def test_a_profile_only_accepts_compatible_settings(call, add_provider, add_model):
    provider = await add_provider()
    chat = await add_model(provider, "gpt-4.1")
    picky = await add_model(provider, "gpt-5-mini")
    vectors = await add_model(provider, "text-embedding-3-small", modelType="EMBEDDING")
    good = {"version": 0, "primaryModelId": chat["id"], "maxOutputTokens": 100}

    async def refused(name: str, **changes) -> list[str]:
        return fields(await call("PUT", f"profiles/{name}", good | changes))

    assert await refused("FAST", primaryModelId=vectors["id"]) == ["primaryModelId"]
    assert await refused("EMBEDDING", maxOutputTokens=None) == ["primaryModelId"]
    assert await refused("FAST", fallbackModelId=chat["id"]) == ["fallbackModelId"]
    assert await refused("FAST", fallbackModelId=vectors["id"]) == ["fallbackModelId"]
    assert await refused("FAST", maxOutputTokens=None) == ["maxOutputTokens"]
    assert await refused("FAST", maxOutputTokens=4_001) == ["maxOutputTokens"]
    assert await refused("FAST", primaryModelId=picky["id"], temperature=0.2) == ["temperature"]
    embedding = {"version": 0, "primaryModelId": vectors["id"]}
    assert (await call("PUT", "profiles/EMBEDDING", embedding)).status_code == 200
    assert (await call("PUT", "profiles/FAST", good | {"temperature": 0.2})).status_code == 200


async def test_a_profile_change_needs_the_version_that_was_read(call, add_provider, add_model):
    model = await add_model(await add_provider(), "gpt-4.1")
    body = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 100}
    first = await call("PUT", "profiles/FAST", body)
    assert first.json()["data"]["version"] == 1
    assert (await call("PUT", "profiles/FAST", body)).status_code == 409
    second = await call("PUT", "profiles/FAST", body | {"version": 1})
    assert second.json()["data"]["version"] == 2


async def test_the_policy(call, add_provider):
    provider = await add_provider()
    assert (await call("GET", "policy")).json()["data"]["dailyBudgetUsd"] == 5
    changes = {"dailyBudgetUsd": 1.5, "allowedProviderIds": [provider["id"]]}
    policy = (await call("PATCH", "policy", changes)).json()["data"]
    assert (policy["dailyBudgetUsd"], policy["allowedProviderIds"]) == (1.5, [provider["id"]])
    assert policy["monthlyBudgetUsd"] == 50
    assert (await call("PATCH", "policy", {"allowedProviderIds": None})).status_code == 200
    unknown = {"allowedProviderIds": [str(uuid4())]}
    assert fields(await call("PATCH", "policy", unknown)) == ["allowedProviderIds"]
    assert fields(await call("PATCH", "policy", {"allowedProviderIds": []}))
    assert fields(await call("PATCH", "policy", {"dailyBudgetUsd": -1}))


async def test_a_connection_test_updates_the_provider(call, stub, add_provider, add_model):
    provider = await add_provider()
    model = await add_model(provider, "gpt-4.1")
    path = f"providers/{provider['id']}/test"

    async def test_connection() -> tuple[dict, dict]:
        result = (await call("POST", path, {"modelId": model["id"]})).json()["data"]
        return result, (await call("GET", "providers")).json()["data"][0]

    result, provider = await test_connection()
    assert result["connected"] is True
    assert (provider["status"], provider["lastError"]) == ("CONNECTED", None)
    assert stub.requests[0]["key"] == f"Bearer {API_KEY}"

    stub.script({"status": 401})
    result, provider = await test_connection()
    assert (result["connected"], result["errorCode"]) == (False, "AUTHENTICATION")
    assert (provider["status"], provider["lastError"]) == ("FAILED", "AUTHENTICATION")
    assert "sk-leaked-key" not in str(result)

    await call("PATCH", "policy", {"enabled": False})
    assert (await call("POST", path, {"modelId": model["id"]})).status_code == 409
    assert len(stub.requests) == 2

    usage = (await call("GET", "usage?days=1")).json()["data"]
    assert (usage["totals"]["attempts"], usage["totals"]["failures"]) == (2, 1)
    assert usage["totals"]["costUsd"] == usage["spentTodayUsd"] == 0.002
    assert usage["errors"] == [{"errorCode": "AUTHENTICATION", "count": 1}]
    assert usage["byModel"][0]["modelId"] == model["id"]
    assert len(usage["byDay"]) == 1


@pytest.mark.parametrize(
    ("provider_type", "identifier"),
    [
        ("OPENAI", "gpt-4.1"),
        ("ANTHROPIC", "claude-haiku-4-5"),
        ("GEMINI", "gemini-2.5-flash"),
        ("XAI", "grok-4"),
    ],
)
async def test_every_provider_speaks_its_own_protocol(
    call, db, stub, add_provider, add_model, provider_type, identifier
):
    provider = await add_provider(providerType=provider_type)
    model = await add_model(provider, identifier)
    response = await call("POST", f"providers/{provider['id']}/test", {"modelId": model["id"]})
    assert response.json()["data"]["connected"] is True, response.text
    assert stub.requests[0]["key"].endswith(API_KEY)
    assert await db.fetchval("SELECT total_tokens FROM ai_usage_logs") == 1500


async def test_a_model_is_tested_through_its_own_provider(call, add_provider, add_model):
    model = await add_model(await add_provider(), "gpt-4.1")
    other = await add_provider("Other")
    response = await call("POST", f"providers/{other['id']}/test", {"modelId": model["id"]})
    assert response.status_code == 404
