from urllib.parse import urlsplit
from uuid import uuid4

import httpx
import pytest

from app.modules.ai_settings import ollama
from tests.integration.ai.conftest import created


def setup(port: int) -> dict:
    return {
        "id": str(uuid4()),
        "modelId": str(uuid4()),
        "name": "Local",
        "port": port,
        "modelIdentifier": "qwen3.5:4b",
        "contextWindow": 4096,
        "maxOutputTokens": 2048,
    }


@pytest.mark.parametrize(
    "body",
    [
        {"port": 0},
        {"port": 65536},
        {"port": "11434"},
        {"port": 11434, "host": "other"},
        {"port": 11434, "address": "http://169.254.169.254"},
        {"port": 11434, "address": "http://ollama.example.com"},
    ],
)
async def test_discovery_only_accepts_a_known_kind_of_server(call, body):
    assert (await call("POST", "ollama/discover", body)).status_code == 400


async def test_discovery_prioritises_loaded_models_and_tolerates_missing_runtime_data(
    call, monkeypatch
):
    async def metadata(origin, path):
        assert origin == "http://192.168.1.20:11500"
        if path == "tags":
            vectors = {"name": "a-vectors", "capabilities": ["embedding"]}
            chat = {"name": "qwen3.5:4b", "capabilities": ["completion", "thinking"]}
            return {"models": [vectors, {"name": "alpha"}, chat]}
        assert path == "ps"
        return {"models": [{"name": "qwen3.5:4b", "context_length": 4096}]}

    monkeypatch.setattr(ollama, "_request", metadata)
    body = {"address": "http://192.168.1.20", "port": 11500}
    result = await created(call("POST", "ollama/discover", body))
    assert result["models"] == [
        {"identifier": "qwen3.5:4b", "contextWindow": 4096},
        {"identifier": "alpha", "contextWindow": None},
    ]


async def test_ollama_registration_and_real_litellm_request(call, stub, monkeypatch, db):
    async def metadata(origin, path, model):
        assert f"{origin}/v1" == stub.url
        assert (path, model) == ("show", "qwen3.5:4b")
        return {"capabilities": ["completion", "thinking", "tools"]}

    monkeypatch.setattr(ollama, "_request", metadata)
    body = setup(urlsplit(stub.url).port)
    result = await created(call("POST", "ollama", body))
    assert result == {"providerId": body["id"], "modelId": body["modelId"]}
    provider = (await call("GET", "providers")).json()["data"][0]
    assert provider["providerType"] == "OLLAMA"
    assert provider["baseUrl"] == stub.url
    assert provider["status"] == "UNTESTED"
    model = (await call("GET", "models")).json()["data"][0]
    assert model["capabilities"] == {
        "structuredOutputs": True,
        "reasoning": True,
        "vision": False,
        "toolCalling": True,
    }
    assert model["inputCostPerMillion"] == model["outputCostPerMillion"] == 0
    path = f"providers/{provider['id']}"
    test = await created(call("POST", f"{path}/test", {"modelId": model["id"]}))
    assert test["connected"]
    assert stub.requests[0]["model"] == "qwen3.5:4b"
    assert stub.requests[0]["reasoning_effort"] == "none"
    assert await db.fetchval("SELECT estimated_cost_usd FROM ai_usage_logs") == 0
    assert (await call("PATCH", path, {"baseUrl": "https://example.com/v1"})).status_code == 400
    changed = await created(call("PATCH", path, {"baseUrl": "http://192.168.1.20:11435"}))
    assert changed["baseUrl"] == "http://192.168.1.20:11435/v1"
    assert changed["status"] == "UNTESTED"
    assert changed["lastTestedAt"] is None


async def test_missing_or_non_chat_model_never_leaves_a_partial_provider(call, db, monkeypatch):
    async def metadata(*args):
        return {"capabilities": ["embedding"]}

    monkeypatch.setattr(ollama, "_request", metadata)
    response = await call("POST", "ollama", setup(11434))
    assert response.status_code == 400
    assert response.json()["error"]["details"][0]["field"] == "modelIdentifier"
    assert await db.fetchval("SELECT count(*) FROM ai_providers") == 0
    assert await db.fetchval("SELECT count(*) FROM ai_models") == 0


async def test_discovery_handles_an_unreachable_server(call, monkeypatch):
    async def unreachable(*args, **kwargs):
        raise httpx.ConnectError("unavailable")

    monkeypatch.setattr(httpx.AsyncClient, "get", unreachable)
    reply = await call("POST", "ollama/discover", {"port": 11434})
    assert reply.status_code == 409
    assert "Cannot reach Ollama" in reply.json()["error"]["message"]


@pytest.mark.parametrize(
    "reply",
    [
        httpx.Response(200, text="<html>"),
        httpx.Response(200, json=[]),
        httpx.Response(200, json={"models": "none"}),
        httpx.Response(302, headers={"location": "http://169.254.169.254"}),
        httpx.Response(404),
    ],
)
async def test_another_service_is_not_taken_for_ollama(call, monkeypatch, reply):
    async def get(_client, url):
        reply.request = httpx.Request("GET", url)
        return reply

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    answer = await call("POST", "ollama/discover", {"port": 11434})
    assert answer.status_code == 409
    assert "at this address" in answer.json()["error"]["message"]


REMOTE = {"capabilities": ["completion"], "remote_host": "https://ollama.com", "remote_model": "x"}


async def test_a_cloud_model_of_ollama_is_not_a_local_one(call, db, stub, monkeypatch):
    """Its requests go through the local server, then outside."""

    async def metadata(_origin, path, model=None):
        if path == "tags":
            return {"models": [{"name": "x:cloud", **REMOTE}, {"name": "qwen3.5:4b"}]}
        return REMOTE if model == "x:cloud" else {"capabilities": ["completion"], "models": []}

    monkeypatch.setattr(ollama, "_request", metadata)
    found = await created(call("POST", "ollama/discover", {"port": 11434}))
    assert [model["identifier"] for model in found["models"]] == ["qwen3.5:4b"]

    first = setup(urlsplit(stub.url).port)
    refused = await call("POST", "ollama", first | {"modelIdentifier": "x:cloud"})
    assert refused.status_code == 400
    assert await db.fetchval("SELECT count(*) FROM ai_providers") == 0

    await created(call("POST", "ollama", first))
    second = {
        "id": str(uuid4()),
        "providerId": first["id"],
        "modelIdentifier": "x:cloud",
        "displayName": "Another",
        "contextWindow": 4096,
        "maxOutputTokens": 1024,
        "inputCostPerMillion": 0,
        "outputCostPerMillion": 0,
        "capabilities": {"structuredOutputs": True},
    }
    refused = await call("POST", "models", second)
    assert refused.status_code == 400
    assert refused.json()["error"]["details"][0]["field"] == "modelIdentifier"
    await created(call("POST", "models", second | {"modelIdentifier": "llama:8b"}))
