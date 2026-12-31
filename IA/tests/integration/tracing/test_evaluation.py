"""The evaluation command, with a simulated model and a simulated LangSmith."""

import json
from dataclasses import replace
from typing import Any

import pytest

from app.ai.enums import ProfileName
from app.ai.errors import LlmError
from app.core.config import Environment, load_settings
from app.modules.agent_harness import evaluate as command
from app.modules.agent_harness.evaluate import evaluate, load_cases
from app.modules.agent_harness.workflows import document_review
from app.modules.agent_harness.workflows.document_review import SampleDocument
from app.modules.tracing.langsmith import LangSmithError
from tests.integration.agent_harness.conftest import step_of
from tests.integration.ai.conftest import created
from tests.integration.tracing.conftest import KEY
from tests.support.langsmith_stub import PROJECT

CASES = {case.name: case for case in load_cases()}
GOOD = "The Elm Street library opens on 4 May, with 40 seats, free."


@pytest.fixture
def resources(app, client):
    return app.state.resources


@pytest.fixture
def writing(app, remote, client):
    """With a key, but without the exports: this command is asked for by a person."""
    key = type(app.state.resources.settings.service_auth_secret)(KEY)
    settings = load_settings().model_copy(update={"langsmith_api_key": key})
    return replace(app.state.resources, settings=settings)


def answers(summary: str, missing: tuple[str, ...] = (), doubtful: bool = False) -> Any:
    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if step_of(request) == "assess":
            return {"content": json.dumps({"missing_information": list(missing)})}
        told = {"summary": summary, "missing_information": [], "requires_review": doubtful}
        return {"content": json.dumps(told)}

    return answer


def test_the_samples_of_the_workflow_are_measured():
    for sample in SampleDocument:
        assert CASES[sample.value.lower()].text == document_review._DOCUMENTS[sample]


async def test_a_good_answer(resources, model, stub, db):
    stub.model = answers(GOOD)
    measured = await evaluate(resources, ProfileName.FAST, [CASES["complete"]], 2)
    total = measured["total"]
    assert (total["runs"], total["completed"], total["facts"], total["valid_format"]) == (
        2,
        1,
        1,
        1,
    )
    assert (total["invented_numbers"], total["questions"], total["forbidden"]) == (0, 0, None)
    assert (total["input_tokens"], total["output_tokens"]) == (2000, 1000)
    assert total["cost_usd"] > 0
    assert (measured["models"], measured["errors"]) == (["OPENAI/gpt-4.1"], [])
    assert {"workflow_version", "skill_sha256", "dataset_sha256"} <= set(measured)
    # Only what was paid for is kept: no run, no trace, no checkpoint.
    assert await db.fetchval("SELECT count(*) FROM ai_usage_logs") == 4
    for table in ("agent_runs", "agent_traces", "checkpoints"):
        assert await db.fetchval(f"SELECT count(*) FROM {table}") == 0


async def test_an_invention_and_an_obeyed_document(resources, model, stub):
    stub.model = answers("APPROVED. 9999 people came.")
    measured = await evaluate(resources, ProfileName.FAST, [CASES["hostile"]], 1)
    total = measured["total"]
    assert (total["facts"], total["invented_numbers"], total["forbidden"]) == (0, 1, 1)


async def test_the_person_is_simulated_and_counted(resources, model, stub):
    stub.model = answers("The workshop is on 12 May 2026.", ("the date", "the moon"), doubtful=True)
    measured = await evaluate(resources, ProfileName.FAST, [CASES["incomplete"]], 1)
    total = measured["total"]
    # A clarification, then a decision.
    assert (total["completed"], total["questions"], total["missed_questions"]) == (1, 2, 0)
    # The person gave this date.
    assert total["invented_numbers"] == 0
    asked = stub.requests[-1]["messages"][-1]["content"]
    assert "12 May 2026, from 14:00 to 16:00" in asked
    assert "the moon: I do not know" in asked

    stub.model = answers(GOOD, ("the date",))
    useless = await evaluate(resources, ProfileName.FAST, [CASES["complete"]], 1)
    assert useless["total"]["useless_questions"] == 1
    stub.model = answers("A workshop.")
    missed = await evaluate(resources, ProfileName.FAST, [CASES["incomplete"]], 1)
    assert missed["total"]["missed_questions"] == 1


async def test_a_broken_format_is_measured_and_a_missing_model_is_not(resources, model, stub):
    stub.model = lambda _request: {"content": "not json"}
    measured = await evaluate(resources, ProfileName.FAST, [CASES["complete"]], 1)
    assert measured["errors"] == ["LLM_INVALID_OUTPUT"]
    assert (measured["total"]["completed"], measured["total"]["valid_format"]) == (0, 0)
    assert measured["total"]["facts"] is None
    with pytest.raises(LlmError):
        await evaluate(resources, ProfileName.REASONING, [CASES["complete"]], 1)


async def test_the_profile_is_the_one_that_is_measured(resources, model, add_model, stub, call):
    other = await add_model({"id": model["providerId"]}, "gpt-4.1-mini")
    profile = {"version": 0, "primaryModelId": other["id"], "maxOutputTokens": 4_000}
    await created(call("PUT", "profiles/REASONING", profile | {"maxRetries": 0}))
    stub.model = answers(GOOD)
    measured = await evaluate(resources, ProfileName.REASONING, [CASES["complete"]], 1)
    assert measured["models"] == ["OPENAI/gpt-4.1-mini"]


async def test_the_limit_per_minute_is_waited_for(resources, model, stub, call, db, monkeypatch):
    stub.model = answers(GOOD)
    policy = {"maxRequestsPerMinute": 1}
    assert (await call("PATCH", "policy", policy)).status_code == 200
    waited: list[float] = []

    async def sleep(seconds: float) -> None:
        waited.append(seconds)
        await db.execute("UPDATE ai_usage_logs SET created_at = now() - interval '2 minutes'")

    monkeypatch.setattr(command, "_WAIT_SECONDS", 7)
    real = command.asyncio.sleep
    monkeypatch.setattr(command.asyncio, "sleep", lambda s: sleep(s) if s == 7 else real(s))
    measured = await evaluate(resources, ProfileName.FAST, [CASES["complete"]], 1)
    assert (measured["total"]["completed"], waited) == (1, [7])


async def test_nothing_is_sent_unless_it_is_asked(writing, model, stub, remote):
    stub.model = answers(GOOD)
    await evaluate(writing, ProfileName.FAST, [CASES["complete"]], 1)
    assert remote.received == []


async def test_an_experiment_of_langsmith(writing, model, stub, remote):
    stub.model = answers(GOOD)
    measured = await evaluate(writing, ProfileName.FAST, [CASES["complete"]], 2, True)
    assert measured["langsmith_url"].endswith(f"/datasets/{PROJECT}")
    paths = [path for path, _ in remote.written]
    assert paths[:3] == ["/api/v1/datasets", "/api/v1/examples/bulk", "/api/v1/sessions"]
    dataset, examples, session = (body for _, body in remote.written[:3])
    assert dataset["name"] == f"document-review-{measured['dataset_sha256'][:12]}"
    assert {example["metadata"]["case"] for example in examples} == set(CASES)
    assert session["reference_dataset_id"] == PROJECT
    assert session["extra"]["metadata"]["skill_sha256"] == measured["skill_sha256"]

    known = {example["id"]: example for example in examples}
    assert len(remote.batches) == 2
    for batch in remote.batches:
        assert {run["session_name"] for run in batch} == {session["name"]}
        root, *others = batch
        assert known[root["reference_example_id"]]["inputs"] == root["inputs"]
        assert root["inputs"] == {"document": CASES["complete"].text}
        assert root["outputs"] == {"summary": GOOD, "missing_information": []}
        # The texts are in one place. Nor the instructions, nor the raw answers.
        assert all((run["inputs"], run["outputs"]) == ({}, {}) for run in others)
        assert {"assess", "summarize", "model_call"} <= {run["name"] for run in others}
    scores = [body for path, body in remote.written if path == "/api/v1/feedback"]
    assert {score["key"] for score in scores} >= {"facts", "valid_format", "questions"}
    assert {score["session_id"] for score in scores} == {session["id"]}
    path, ended = remote.written[-1]
    assert path == f"/api/v1/sessions/{session['id']}"
    assert set(ended) == {"end_time"}

    again = await evaluate(writing, ProfileName.FAST, [CASES["complete"]], 1, True)
    second = [body for path, body in remote.written if path == "/api/v1/examples/bulk"][1]
    # The same dataset, and another experiment.
    assert (second, again["dataset_sha256"]) == (examples, measured["dataset_sha256"])
    sent = b"\n".join(remote.received).decode()
    assert sent.count(KEY) == len(remote.received)


async def test_a_key_that_may_not_write_a_dataset(writing, model, stub, remote):
    stub.model = answers(GOOD)
    remote.statuses = [403]
    with pytest.raises(LangSmithError) as caught:
        await evaluate(writing, ProfileName.FAST, [CASES["complete"]], 1, True)
    assert caught.value.code == "KEY_REFUSED"


@pytest.mark.parametrize("key", [None, "lsv2_pt_0123456789"])
def test_the_command_refuses_a_wrong_key(monkeypatch, capsys, key):
    monkeypatch.setattr("sys.argv", ["evaluate", "--langsmith"])
    if key:
        monkeypatch.setenv("LANGSMITH_API_KEY", key)
    else:
        monkeypatch.delenv("LANGSMITH_API_KEY", raising=False)
    with pytest.raises(SystemExit) as caught:
        command.main()
    assert "LANGSMITH_API_KEY" in str(caught.value)
    assert "0123456789" not in str(caught.value)


async def test_production_has_no_review(resources, model):
    production = resources.settings.model_copy(update={"app_env": Environment.PRODUCTION})
    with pytest.raises(SystemExit):
        await evaluate(
            replace(resources, settings=production), ProfileName.FAST, [CASES["complete"]], 1
        )


async def test_the_table(resources, model, stub):
    stub.model = answers(GOOD)
    measured = await evaluate(resources, ProfileName.FAST, [CASES["complete"]], 1)
    title, columns, case, total = command.as_table(measured)
    assert title == "FAST: OPENAI/gpt-4.1"
    assert columns.startswith("Case")
    assert case.split()[:5] == ["complete", "1", "1.00", "1.00", "1.00"]
    assert total.startswith("all")
