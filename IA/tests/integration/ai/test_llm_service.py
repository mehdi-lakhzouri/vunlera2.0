import asyncio
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID, uuid4

import pytest
from pydantic import BaseModel

from app.ai import service as service_module
from app.ai.enums import ProfileName
from app.ai.errors import LlmError
from app.ai.schemas.llm import Message, TokenUsage
from app.ai.service import Origin
from tests.integration.ai.conftest import created

FAST = ProfileName.FAST
HELLO = [Message(role="user", content="Hello")]
ORIGIN = Origin(project_id=uuid4(), user_id=uuid4())


class Verdict(BaseModel):
    severity: str


@pytest.fixture(autouse=True)
def _no_waiting(monkeypatch):
    monkeypatch.setattr(service_module, "MAX_BACKOFF_SECONDS", 0)


@pytest.fixture
async def models(call, add_provider, add_model) -> dict[str, Any]:
    """FAST: gpt-4.1 at the main provider, then gpt-4.1-mini at the backup one."""
    main, backup = await add_provider(), await add_provider("Backup", apiKey="sk-backup-key-1")
    primary, fallback = await add_model(main, "gpt-4.1"), await add_model(backup, "gpt-4.1-mini")
    return {"main": main, "backup": backup, "primary": primary, "fallback": fallback}


@pytest.fixture
async def fast(call, models) -> Callable[..., Awaitable[dict[str, Any]]]:
    version = 0

    async def configure(**fields: Any) -> dict[str, Any]:
        nonlocal version
        body = {
            "version": version,
            "primaryModelId": models["primary"]["id"],
            "fallbackModelId": models["fallback"]["id"],
            "maxOutputTokens": 1_000,
            "maxRetries": 1,
        }
        version += 1
        return await created(call("PUT", "profiles/FAST", body | fields))

    await configure()
    return configure


async def rows(db) -> list[Any]:
    return await db.fetch("SELECT * FROM ai_usage_logs ORDER BY created_at")


async def failure(awaitable: Awaitable[Any]) -> str:
    with pytest.raises(LlmError) as caught:
        await awaitable
    assert "sk-" not in str(caught.value)
    return caught.value.code.value


async def test_an_answer_and_its_usage(db, stub, service, fast, models):
    result = await service.complete(FAST, HELLO, ORIGIN)
    assert (result.output, result.fallback_used) == ("OK", False)
    # 1000 input tokens at 1 USD per million, 500 output tokens at 2.
    assert float(result.cost_usd) == 0.002
    (row,) = await rows(db)
    assert (row["status"], row["total_tokens"], row["attempt_number"]) == ("SUCCEEDED", 1500, 1)
    assert float(row["estimated_cost_usd"]) == 0.002
    assert row["project_id"] == ORIGIN.project_id
    assert row["user_id"] == ORIGIN.user_id
    assert row["model_id"] == UUID(models["primary"]["id"])
    assert "Hello" not in str(dict(row))


async def test_structured_outputs(db, stub, service, fast):
    stub.script({"content": '{"severity": "high"}'})
    result = await service.complete_structured(FAST, HELLO, Verdict, ORIGIN)
    assert result.output == Verdict(severity="high")
    assert stub.requests[0]["response_format"]["type"] == "json_schema"

    stub.script({"content": "not json"})
    code = await failure(service.complete_structured(FAST, HELLO, Verdict, ORIGIN))
    assert code == "INVALID_OUTPUT"
    # Two attempts on each model, and the provider billed them all.
    failed = (await rows(db))[1:]
    assert [row["error_code"] for row in failed] == ["INVALID_OUTPUT"] * 4
    assert all(float(row["estimated_cost_usd"]) == 0.002 for row in failed)


async def test_structured_outputs_need_a_capable_model(call, stub, service, fast, models):
    for name in ("primary", "fallback"):
        await created(call("PATCH", f"models/{models[name]['id']}", {"capabilities": {}}))
    code = await failure(service.complete_structured(FAST, HELLO, Verdict, ORIGIN))
    assert (code, stub.requests) == ("NOT_CONFIGURED", [])


async def test_a_temporary_failure_is_retried(db, stub, service, fast):
    stub.script({"status": 503}, {})
    assert (await service.complete(FAST, HELLO, ORIGIN)).fallback_used is False
    first, second = await rows(db)
    assert (first["status"], first["error_code"]) == ("FAILED", "UNAVAILABLE")
    assert first["estimated_cost_usd"] == 0
    assert second["status"] == "SUCCEEDED"


@pytest.mark.parametrize(
    ("status", "code", "attempts"),
    [(429, "RATE_LIMITED", 2), (500, "UNAVAILABLE", 2), (401, "AUTHENTICATION", 1)],
)
async def test_the_fallback_takes_over(db, stub, service, fast, models, status, code, attempts):
    stub.script(*[{"status": status}] * attempts, {})
    result = await service.complete(FAST, HELLO, ORIGIN)
    assert result.fallback_used is True
    assert result.model_id == UUID(models["fallback"]["id"])
    assert stub.requests[-1]["key"] == "Bearer sk-backup-key-1"
    logged = await rows(db)
    assert [row["error_code"] for row in logged] == [code] * attempts + [None]
    assert [row["attempt_number"] for row in logged] == list(range(1, attempts + 2))
    assert [row["fallback_used"] for row in logged] == [False] * attempts + [True]


async def test_a_bad_request_is_neither_retried_nor_sent_elsewhere(stub, service, fast):
    stub.script({"status": 400})
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "INVALID_REQUEST"
    assert len(stub.requests) == 1


@pytest.mark.parametrize(
    ("finish", "code"), [("length", "OUTPUT_TRUNCATED"), ("content_filter", "CONTENT_FILTERED")]
)
async def test_an_incomplete_answer_is_an_error(stub, service, fast, finish, code):
    stub.script({"finish": finish})
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == code
    assert len(stub.requests) == 1


LOCAL = {"structuredOutputs": True, "reasoning": True}


@pytest.mark.parametrize(
    ("mode", "effort"), [("DEFAULT", None), ("ENABLED", "medium"), ("DISABLED", "none")]
)
async def test_the_thinking_mode_reaches_the_provider(
    stub, service, fast, models, add_model, mode, effort
):
    local = await add_model(models["main"], "qwen3.5:4b", capabilities=LOCAL)
    await fast(primaryModelId=local["id"], fallbackModelId=None, thinkingMode=mode)
    await service.complete(FAST, HELLO, ORIGIN)
    assert stub.requests[0].get("reasoning_effort") == effort


async def test_what_a_model_thinks_is_paid_but_not_kept(
    db, stub, service, fast, add_provider, add_model
):
    gemini = await add_provider("Gemini", providerType="GEMINI")
    model = await add_model(gemini, "gemini-2.5-flash", capabilities=LOCAL)
    await fast(primaryModelId=model["id"], fallbackModelId=None, thinkingMode="ENABLED")
    stub.script({"reasoning": "a private thought"})
    result = await service.complete(FAST, HELLO, ORIGIN)
    assert stub.requests[0]["generationConfig"]["thinkingConfig"]["thinkingBudget"] > 0
    assert (result.output, result.usage) == ("OK", TokenUsage(1000, 800))
    (row,) = await rows(db)
    assert row["output_tokens"] == 800

    await fast(primaryModelId=model["id"], fallbackModelId=None, thinkingMode="DISABLED")
    stub.script({})
    await service.complete(FAST, HELLO, ORIGIN)
    assert stub.requests[1]["generationConfig"]["thinkingConfig"]["thinkingBudget"] == 0


@pytest.mark.parametrize("status", [429, 503])
@pytest.mark.parametrize(
    ("provider", "identifier"),
    [
        ("OPENAI", "gpt-4.1"),
        ("ANTHROPIC", "claude-haiku-4-5"),
        ("GEMINI", "gemini-2.5-flash"),
        ("XAI", "grok-4.3"),
    ],
)
async def test_only_the_service_retries(
    db, stub, service, fast, add_provider, add_model, provider, identifier, status
):
    """No client below adds its own retries: they would be neither budgeted nor logged."""
    other = await add_provider("Other", providerType=provider)
    model = await add_model(other, identifier)
    await fast(primaryModelId=model["id"], fallbackModelId=None, maxRetries=2)
    stub.script({"status": status})
    code = await failure(service.complete(FAST, HELLO, ORIGIN))
    assert code == ("RATE_LIMITED" if status == 429 else "UNAVAILABLE")
    assert len(stub.requests) == len(await rows(db)) == 3


async def test_a_model_that_thinks_anyway_is_an_error(
    db, stub, service, fast, models, add_model, caplog
):
    caplog.set_level("DEBUG")
    local = await add_model(models["main"], "qwen3.5:4b", capabilities=LOCAL)
    await fast(primaryModelId=local["id"], fallbackModelId=None, thinkingMode="DISABLED")
    stub.script({"reasoning": "a private thought"})
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "THINKING_NOT_DISABLED"
    # Asked once, and paid.
    (row,) = await rows(db)
    assert (row["status"], row["total_tokens"]) == ("FAILED", 1500)
    assert float(row["estimated_cost_usd"]) == 0.002

    # Left to the provider, the same answer is fine. The thought is nowhere.
    await fast(primaryModelId=local["id"], fallbackModelId=None)
    result = await service.complete(FAST, HELLO, ORIGIN)
    assert result.output == "OK"
    assert "private thought" not in f"{result} {[dict(r) for r in await rows(db)]} {caplog.text}"


async def test_a_model_changed_after_its_profile_is_refused(
    call, stub, service, fast, models, add_model
):
    local = await add_model(models["main"], "qwen3.5:4b", capabilities=LOCAL)
    await fast(primaryModelId=local["id"], fallbackModelId=None, thinkingMode="DISABLED")
    change = {"capabilities": {"structuredOutputs": True}}
    await created(call("PATCH", f"models/{local['id']}", change))
    code = await failure(service.complete(FAST, HELLO, ORIGIN))
    assert (code, stub.requests) == ("NOT_CONFIGURED", [])


async def test_the_policy_can_forbid_the_fallback(call, stub, service, fast):
    await created(call("PATCH", "policy", {"fallbackEnabled": False}))
    stub.script({"status": 401})
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "AUTHENTICATION"
    assert len(stub.requests) == 1


async def test_a_disabled_provider_is_never_called(call, stub, service, fast, models):
    await created(call("PATCH", f"providers/{models['main']['id']}", {"enabled": False}))
    assert (await service.complete(FAST, HELLO, ORIGIN)).fallback_used is True
    await created(call("PATCH", f"models/{models['fallback']['id']}", {"enabled": False}))
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "NOT_CONFIGURED"
    assert len(stub.requests) == 1


async def test_a_profile_must_be_configured(stub, service):
    code = await failure(service.complete(ProfileName.REASONING, HELLO, ORIGIN))
    assert (code, stub.requests) == ("NOT_CONFIGURED", [])


async def test_a_timeout_keeps_the_highest_cost(db, stub, service, fast):
    await fast(timeoutSeconds=1, maxRetries=0, fallbackModelId=None)
    stub.script({"delay": 1.5})
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "TIMEOUT"
    (row,) = await rows(db)
    assert row["error_code"] == "TIMEOUT"
    assert float(row["estimated_cost_usd"]) >= 0.002


async def test_a_cancelled_call_does_not_stay_pending(db, stub, service, fast):
    stub.script({"delay": 1})
    task = asyncio.create_task(service.complete(FAST, HELLO, ORIGIN))
    async with asyncio.timeout(10):
        while not stub.requests:  # noqa: ASYNC110
            await asyncio.sleep(0.02)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    (row,) = await rows(db)
    assert (row["status"], row["error_code"]) == ("FAILED", "CANCELLED")
    assert row["estimated_cost_usd"] > 0


@pytest.mark.parametrize(
    ("policy", "code"),
    [
        ({"enabled": False}, "AI_DISABLED"),
        ({"dailyBudgetUsd": 0.001}, "BUDGET_EXCEEDED"),
        ({"monthlyBudgetUsd": 0.001}, "BUDGET_EXCEEDED"),
        ({"maxTokensPerRequest": 1_000}, "TOO_MANY_TOKENS"),
    ],
)
async def test_the_policy_refuses_before_anything_is_sent(
    call, db, stub, service, fast, policy, code
):
    await created(call("PATCH", "policy", policy))
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == code
    assert (stub.requests, await rows(db)) == ([], [])


async def test_parallel_calls_cannot_exceed_the_limits(call, stub, service, fast):
    await created(call("PATCH", "policy", {"maxConcurrentRequests": 2}))
    stub.script({"delay": 1})
    calls = [service.complete(FAST, HELLO, ORIGIN) for _ in range(6)]
    results = await asyncio.gather(*calls, return_exceptions=True)
    refused = [r.code.value for r in results if isinstance(r, LlmError)]
    assert refused == ["TOO_MANY_CONCURRENT_REQUESTS"] * 4
    assert len(stub.requests) == 2

    # Nothing is running any more, but two calls were made this minute.
    await created(call("PATCH", "policy", {"maxRequestsPerMinute": 2}))
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "TOO_MANY_REQUESTS"


async def test_parallel_calls_cannot_spend_the_same_budget(call, db, stub, service, fast):
    # One call reserves a little more than 0.002 USD.
    await created(call("PATCH", "policy", {"dailyBudgetUsd": 0.005}))
    stub.script({"delay": 1})
    calls = [service.complete(FAST, HELLO, ORIGIN) for _ in range(4)]
    results = await asyncio.gather(*calls, return_exceptions=True)
    refused = [r.code.value for r in results if isinstance(r, LlmError)]
    assert refused == ["BUDGET_EXCEEDED"] * 2
    assert len(await rows(db)) == 2


async def test_a_crashed_process_does_not_block_the_next_calls(call, db, stub, service, fast):
    await created(call("PATCH", "policy", {"maxConcurrentRequests": 1}))
    await service.complete(FAST, HELLO, ORIGIN)
    await db.execute("UPDATE ai_usage_logs SET status = 'PENDING'")
    assert await failure(service.complete(FAST, HELLO, ORIGIN)) == "TOO_MANY_CONCURRENT_REQUESTS"
    await db.execute("UPDATE ai_usage_logs SET created_at = now() - interval '16 minutes'")
    assert (await service.complete(FAST, HELLO, ORIGIN)).output == "OK"


async def test_sensitive_data_is_hidden_from_the_provider(call, stub, service, fast):
    secret = [Message(role="user", content="Login admin@corp.example with password=hunter2")]
    await service.complete(FAST, secret, ORIGIN)
    sent = str(stub.requests[0]["messages"])
    assert "hunter2" not in sent
    assert "admin@corp.example" not in sent

    await created(call("PATCH", "policy", {"sensitiveDataRedaction": False}))
    await service.complete(FAST, secret, ORIGIN)
    assert "hunter2" in str(stub.requests[1]["messages"])


async def test_embeddings(db, call, stub, service, add_model, models):
    vectors = await add_model(models["main"], "text-embedding-3-small", modelType="EMBEDDING")
    body = {"version": 0, "primaryModelId": vectors["id"]}
    await created(call("PUT", "profiles/EMBEDDING", body))
    result = await service.embed(["one", "two password=hunter2"], ORIGIN)
    assert result.output == [[0.1, 0.2], [0.1, 0.2]]
    assert "hunter2" not in str(stub.requests[0]["input"])
    (row,) = await rows(db)
    assert (row["input_tokens"], row["output_tokens"]) == (1000, 0)


async def test_the_logs_hold_neither_the_key_nor_the_prompt(stub, service, fast, caplog):
    caplog.set_level("DEBUG")
    stub.script({"status": 400})
    await failure(service.complete(FAST, [Message(role="user", content="my-prompt")], ORIGIN))
    assert "INVALID_REQUEST" in caplog.text
    for secret in ("my-prompt", "sk-test", "sk-leaked"):
        assert secret not in caplog.text
