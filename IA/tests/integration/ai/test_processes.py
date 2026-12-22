"""What only shows with real processes: shared limits, and everything they print."""

import asyncio
import json

import httpx
import pytest

from tests.integration.ai.conftest import API_KEY, created
from tests.support.processes import free_port, run, running, wait_until
from tests.support.tokens import bearer, service_token

PROMPT = "synthetic-prompt-7431"
ANSWER = "synthetic-answer-9925"
SESSION = "tests.support.llm_session"


@pytest.fixture
async def fast(call, add_provider, add_model) -> None:
    model = await add_model(await add_provider(), "gpt-4.1")
    profile = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 1_000}
    await created(call("PUT", "profiles/FAST", profile | {"maxRetries": 0}))


@pytest.mark.parametrize("budget", ["dailyBudgetUsd", "monthlyBudgetUsd"])
async def test_processes_share_one_budget(call, db, stub, fast, budget):
    """45 parallel calls of 0.002 USD, for a budget that pays ten of them."""
    stub.script({"content": '{"severity": "low"}', "delay": 0.5})
    limits = {"maxConcurrentRequests": 1_000, "maxRequestsPerMinute": 10_000}
    await created(call("PATCH", "policy", limits | {budget: 0.021}))

    results = await asyncio.gather(
        *(asyncio.to_thread(run, SESSION, "15", "Hi", LOG_LEVEL="CRITICAL") for _ in range(3))
    )
    outcomes: list[str] = []
    for result in results:
        assert result.returncode == 0, result.stderr
        outcomes += json.loads(result.stdout.splitlines()[-1])

    assert sorted(outcomes) == ["BUDGET_EXCEEDED"] * 35 + ["OK"] * 10
    assert len(stub.requests) == 10
    assert float(await db.fetchval("SELECT sum(estimated_cost_usd) FROM ai_usage_logs")) == 0.02


@pytest.mark.parametrize("log_format", ["console", "json"])
async def test_a_process_never_prints_a_key_or_a_prompt(call, stub, fast, log_format):
    await created(call("PATCH", "policy", {"maxConcurrentRequests": 10}))
    stub.script(
        {"content": f'{{"severity": "{ANSWER}"}}'},
        {"content": ANSWER},
        {"status": 400},
        {"status": 401},
        {"status": 500},
        # The last reply repeats: nothing may come after it.
        {"status": 429},
    )
    result = await asyncio.to_thread(
        run, SESSION, "6", PROMPT, LOG_LEVEL="DEBUG", LOG_FORMAT=log_format
    )
    output = result.stdout + result.stderr
    for secret in (PROMPT, ANSWER, API_KEY, "sk-leaked"):
        assert secret not in output
    outcomes = ["AUTHENTICATION", "INVALID_OUTPUT", "INVALID_REQUEST", "OK", "RATE_LIMITED"]
    assert sorted(json.loads(result.stdout.splitlines()[-1])) == [*outcomes, "UNAVAILABLE"]
    assert all(PROMPT in str(request["messages"]) for request in stub.requests)
    assert output.count("The call failed") == 5


async def test_the_api_never_prints_a_key(stub, fast, db, tmp_path):
    log, port = tmp_path / "api.log", free_port()
    url = f"http://127.0.0.1:{port}/api/v1"
    model = await db.fetchrow("SELECT id, provider_id FROM ai_models")
    test = f"/ai/providers/{model['provider_id']}/test"

    with running(log, "app.main", APP_PORT=str(port), LOG_LEVEL="DEBUG"):

        def ready() -> bool:
            try:
                return httpx.get(f"{url}/health/live").status_code == 200
            except httpx.TransportError:
                return False

        wait_until(ready, "the API")

        def post(path: str, body: str) -> int:
            headers = bearer(service_token()) | {"Content-Type": "application/json"}
            return httpx.post(url + path, content=body, headers=headers, timeout=40).status_code

        assert post("/ai/providers", json.dumps({"apiKey": API_KEY, "name": API_KEY})) == 400
        assert post("/ai/providers", f'{{"apiKey": "{API_KEY}", broken') == 400
        for reply in ({}, {"status": 401}):
            stub.script(reply)
            assert post(test, json.dumps({"modelId": str(model["id"])})) == 200

    output = log.read_text("utf-8")
    assert "The provider call failed" in output
    assert output.count("http.request.completed") >= 4
    assert "sk-" not in output
