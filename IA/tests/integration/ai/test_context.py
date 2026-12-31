"""The context of a question, from the gateway of the agents to the request of a provider."""

import hashlib
import json
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from pydantic import BaseModel, ConfigDict

from app.ai.enums import ProfileName
from app.ai.errors import LlmError
from app.ai.schemas.llm import RunLimits
from app.ai.service import Origin
from app.modules.agent_harness.model_gateway import ModelGateway
from app.modules.ai_settings import ollama
from app.modules.context.contracts import Block, BlockKind, Context, DataClassification
from app.modules.skills.registry import get_registry
from tests.integration.ai.conftest import created

LOCAL, CLOUD = "qwen3.5:4b", "gpt-4.1"


class _Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str


def finding(content: str = "A finding.", **fields: Any) -> Block:
    return Block(BlockKind.DOCUMENT, content, DataClassification.CONFIDENTIAL, **fields)


def sample(content: str = "A sample.", **fields: Any) -> Block:
    return Block(BlockKind.DOCUMENT, content, DataClassification.INTERNAL, **fields)


@pytest.fixture
async def configure(call, stub, add_provider, add_model, monkeypatch):
    """A local model and one outside, which the stub plays both."""

    async def metadata(*_):
        return {"capabilities": ["completion"]}

    monkeypatch.setattr(ollama, "_request", metadata)
    stub.model = lambda _: {"content": json.dumps({"text": "Fine."})}
    setup = {
        "id": str(uuid4()),
        "modelId": str(uuid4()),
        "name": "Local",
        "port": urlsplit(stub.url).port,
        "modelIdentifier": LOCAL,
        "contextWindow": 4_096,
        "maxOutputTokens": 1_024,
    }
    local = (await created(call("POST", "ollama", setup)))["modelId"]
    cloud = (await add_model(await add_provider(), CLOUD))["id"]

    async def profile(primary: str, fallback: str | None = None) -> None:
        known = {LOCAL: local, CLOUD: cloud}
        body = {
            "version": 0,
            "primaryModelId": known[primary],
            "fallbackModelId": known[fallback] if fallback else None,
            "maxOutputTokens": 1_024,
            "maxRetries": 0,
        }
        await created(call("PUT", "profiles/FAST", body))

    return profile


@pytest.fixture
def ask(service):
    async def of(*blocks: Block, task: str = "Summarise.") -> str:
        limits = RunLimits(uuid4(), 10, 1_024)
        gateway = ModelGateway(service, Origin(), limits, get_registry())
        return (await gateway.ask(ProfileName.FAST, Context(task, blocks), _Answer)).text

    return of


async def refused(answer) -> str:
    with pytest.raises(LlmError) as caught:
        await answer
    return caught.value.code.value


@pytest.mark.parametrize("model", [LOCAL, CLOUD])
async def test_any_model_of_the_profile_reads_a_finding(configure, ask, stub, model):
    await configure(model)
    assert await ask(sample(), finding()) == "Fine."
    assert [request["model"] for request in stub.requests] == [model]


async def test_the_fallback_reads_a_finding_too(configure, ask, stub):
    await configure(LOCAL, fallback=CLOUD)
    stub.model = lambda request: (
        {"status": 500} if request["model"] == LOCAL else {"content": json.dumps({"text": "Fine."})}
    )
    assert await ask(finding()) == "Fine."
    assert [request["model"] for request in stub.requests] == [LOCAL, CLOUD]


async def test_each_model_gets_what_fits_in_it(configure, ask, stub):
    await configure(CLOUD, fallback=LOCAL)
    stub.model = lambda request: (
        {"status": 500} if request["model"] == CLOUD else {"content": json.dumps({"text": "Fine."})}
    )
    big = sample("A long story. " * 1_000, name="story", required=False)
    assert await ask(sample("Needed."), big) == "Fine."
    (_, outside), (told, local) = (
        [message["content"] for message in request["messages"]] for request in stub.requests
    )
    assert outside.count("A long story.") == 1_000
    assert "Needed." in local
    assert "A long story." not in local
    assert told.endswith("missing: story.")


async def test_what_ollama_would_cut_is_refused(configure, ask, stub, db):
    """75 fingerprints: LiteLLM counts 2,800 tokens, qwen3.5:4b more than 4,096. Ollama drops the
    instructions without a word, and answers."""
    await configure(LOCAL)
    prints = "\n".join(hashlib.sha256(str(index).encode()).hexdigest() for index in range(75))
    assert await refused(ask(sample(prints))) == "CONTEXT_TOO_LONG"
    assert await refused(ask(sample(), task="Be careful. " * 2_000)) == "CONTEXT_TOO_LONG"
    assert stub.requests == []
    assert await db.fetchval("SELECT count(*) FROM ai_usage_logs") == 0


async def test_the_policy_is_a_limit_too(configure, ask, call, stub):
    await configure(CLOUD)
    await created(call("PATCH", "policy", {"maxTokensPerRequest": 2_000}))
    big = sample("A long story. " * 1_000, name="story", required=False)
    assert await ask(sample("Needed."), big) == "Fine."
    assert "A long story." not in stub.requests[0]["messages"][1]["content"]
    assert await refused(ask(sample("A long story. " * 1_000))) == "TOO_MANY_TOKENS"
    assert len(stub.requests) == 1


async def test_secrets_are_masked_whatever_the_policy_says(configure, ask, call, stub):
    await configure(CLOUD)
    await created(call("PATCH", "policy", {"sensitiveDataRedaction": False}))
    await ask(sample("Login with password=hunter2 now."))
    content = stub.requests[0]["messages"][1]["content"]
    assert content == "<document>\nLogin with password=[REDACTED] now.\n</document>"
