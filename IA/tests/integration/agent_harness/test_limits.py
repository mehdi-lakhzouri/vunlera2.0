"""What stops a run that goes wrong, and what it costs."""

import json

import pytest

from tests.integration.agent_harness.conftest import checkpoints, review_model
from tests.integration.ai.conftest import created


async def _ended(data, run) -> tuple[str, str | None]:
    found = await data("GET", f"/{run}")
    return found["status"], found["errorCode"]


async def test_the_steps_are_limited(db, data, start, work, model, limits):
    limits(agent_max_steps=2)
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "STEP_LIMIT")
    assert await checkpoints(db) == 0


async def test_the_steps_before_a_question_count(data, start, work, model, limits):
    """load_document and assess before it, ask_clarification and summarize after it."""
    for steps, end in ((3, ("FAILED", "STEP_LIMIT")), (4, ("COMPLETED", None))):
        limits(agent_max_steps=steps)
        run = await start("INCOMPLETE")
        await work(run)
        review = (await data("GET", f"/{run}"))["review"]["id"]
        await data("POST", f"/{run}/resume", {"reviewId": review, "answer": {"text": "Hi"}})
        await work(run)
        assert await _ended(data, run) == end


async def test_the_model_calls_are_limited(data, start, work, model, stub, limits):
    limits(agent_max_llm_calls=1)
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_CALL_LIMIT_REACHED")
    assert len(stub.requests) == 1
    # Of one run: the next one has its own.
    other = await start()
    await work(other)
    assert len(stub.requests) == 2


async def test_the_retries_count_as_calls(call, data, start, work, model, stub, limits):
    profile = {"version": 1, "primaryModelId": model["id"], "maxOutputTokens": 4_000}
    await created(call("PUT", "profiles/FAST", profile | {"maxRetries": 5}))
    limits(agent_max_llm_calls=2)
    stub.model = lambda _request: {"status": 503}
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_CALL_LIMIT_REACHED")
    assert len(stub.requests) == 2


@pytest.mark.parametrize(("limit", "sent"), [(100, 100), (100_000, 4_000)])
async def test_the_lowest_output_limit_wins(data, start, work, model, stub, limits, limit, sent):
    limits(agent_max_output_tokens=limit)
    run = await start()
    await work(run)
    assert {request["max_tokens"] for request in stub.requests} == {sent}


async def test_a_run_ends_in_time(db, data, start, work, model, stub, limits):
    limits(agent_timeout_seconds=1.5)
    stub.model = lambda request: review_model(request) | {"delay": 4}
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("TIMEOUT", None)
    assert await checkpoints(db) == 0
    # The provider may bill the call that was given up: its highest cost stays.
    row = await db.fetchrow(
        "SELECT status::text, error_code, estimated_cost_usd FROM ai_usage_logs"
    )
    assert (row["status"], row["error_code"]) == ("FAILED", "CANCELLED")
    assert row["estimated_cost_usd"] > 0


async def test_the_budget_holds(call, data, start, work, model, stub):
    await created(call("PATCH", "policy", {"dailyBudgetUsd": 0}))
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_BUDGET_EXCEEDED")
    assert stub.requests == []


async def test_the_ai_can_be_switched_off(call, data, start, work, model, stub):
    await created(call("PATCH", "policy", {"enabled": False}))
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_AI_DISABLED")
    assert stub.requests == []


async def test_without_a_provider_nothing_pretends_to_answer(data, start, work):
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_NOT_CONFIGURED")


@pytest.mark.parametrize(
    ("reply", "code"),
    [
        ({"status": 503}, "LLM_UNAVAILABLE"),
        ({"content": "Sure! Here it is."}, "LLM_INVALID_OUTPUT"),
        ({"content": json.dumps({"missing_information": "Date"})}, "LLM_INVALID_OUTPUT"),
        (
            {"content": json.dumps({"missing_information": [], "status": "COMPLETED"})},
            "LLM_INVALID_OUTPUT",
        ),
        ({"content": "{}", "finish": "length"}, "LLM_OUTPUT_TRUNCATED"),
    ],
)
async def test_a_model_that_fails_or_answers_anything(
    db, data, start, work, model, stub, reply, code
):
    stub.model = lambda _request: reply
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", code)
    assert len(stub.requests) == 1
    assert await checkpoints(db) == 0


async def test_a_secret_never_leaves(data, db, start, work, model, stub):
    run = await start("INCOMPLETE")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]["id"]
    answer = {"text": "Ask jane@example.com, password=hunter2"}
    await data("POST", f"/{run}/resume", {"reviewId": review, "answer": answer})
    await work(run)
    sent = str(stub.requests)
    assert "hunter2" not in sent
    assert "jane@" not in sent
    assert "sk-test" not in str(await db.fetch("SELECT * FROM agent_runs"))
