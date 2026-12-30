"""What is recorded of a run, and what never is."""

import asyncio
import json
import time
from uuid import UUID, uuid4

import asyncpg
import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.modules.agent_harness import runtime
from app.modules.tracing import store
from app.modules.tracing.recorder import Recorder
from app.workers import tasks
from app.workers.celery_app import TransientTaskError
from tests.integration.agent_harness.conftest import review_model, step_of, work_together
from tests.integration.ai.conftest import API_KEY
from tests.integration.tracing.conftest import tree
from tests.support.environment import RUNTIME_URL

MODEL = ["SKILL", "document-review", "SUCCEEDED", []], ["CONTEXT", "context", "SUCCEEDED", []]
ASKS = [["MODEL", "FAST", "SUCCEEDED", list(MODEL)]]


async def elsewhere(sql: str) -> None:
    """From another thread than the test."""
    connection = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


async def test_a_run_is_told_as_a_tree(db, start, work, model, traces):
    run = await start()
    await work(run)
    (trace,) = await traces(run)
    assert (trace["status"], trace["attempt"], trace["error_code"]) == ("SUCCEEDED", 1, None)
    assert (trace["dropped_spans"], trace["export_status"]) == (0, None)
    assert tree(trace) == [
        ["STEP", "load_document", "SUCCEEDED", []],
        ["STEP", "assess", "SUCCEEDED", ASKS],
        ["STEP", "summarize", "SUCCEEDED", ASKS],
    ]
    assert not any(span["truncated"] for span in trace["spans"])
    assert trace["started_at"] <= min(span["started_at"] for span in trace["spans"])

    details = {span["kind"]: span["details"] for span in trace["spans"]}
    assert details["STEP"] == {}
    assert details["MODEL"] == {"profile": "FAST", "answer_format": "Summary", "local_only": False}
    assert set(details["SKILL"]) == {"version", "sha256"}
    (block,) = details["CONTEXT"].pop("blocks")
    assert set(details["CONTEXT"]) == {"max_tokens", "input_tokens", "duplicates", "sha256"}
    assert (block["kind"], block["classification"], block["kept"]) == ("document", "INTERNAL", True)

    # Tokens and cost are kept once, in the usage log, which knows the span.
    asked = {span["id"] for span in trace["spans"] if span["kind"] == "MODEL"}
    usage = await db.fetch("SELECT agent_span_id, agent_run_id FROM ai_usage_logs")
    assert {row["agent_span_id"] for row in usage} == asked
    assert {row["agent_run_id"] for row in usage} == {UUID(run)}


async def test_a_question_and_its_answer_are_two_executions(data, start, work, model, traces):
    run = await start("INCOMPLETE")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]
    answer = {"reviewId": review["id"], "answer": {"text": "synthetic-answer-77"}}
    await data("POST", f"/{run}/resume", answer)
    await work(run)
    asked, answered = await traces(run)
    assert (asked["status"], answered["status"]) == ("INTERRUPTED", "SUCCEEDED")
    question = ["REVIEW", "CLARIFICATION", "INTERRUPTED", []]
    assert tree(asked)[-1] == ["STEP", "ask_clarification", "INTERRUPTED", [question]]
    assert tree(answered) == [
        ["REVIEW", "CLARIFICATION", "SUCCEEDED", []],
        ["STEP", "ask_clarification", "SUCCEEDED", []],
        ["STEP", "summarize", "SUCCEEDED", ASKS],
    ]
    assert answered["spans"][0]["details"]["waited_seconds"] >= 0


async def test_a_lost_database_leaves_two_executions(start, work, model, traces, lost_database):
    run = await start()
    with pytest.raises(TransientTaskError):
        await work(run)
    await work(run)
    first, second = await traces(run)
    assert (first["status"], first["error_code"]) == ("FAILED", "DATABASE_LOST")
    assert (second["status"], second["attempt"]) == ("SUCCEEDED", 2)
    # What was done before the crash is told once, and what was not is told as a failure.
    assert [step[1:3] for step in tree(first)] == [
        ["load_document", "SUCCEEDED"],
        ["assess", "SUCCEEDED"],
        ["summarize", "FAILED"],
    ]
    assert [step[1:3] for step in tree(second)] == [["summarize", "SUCCEEDED"]]


async def test_the_trace_of_a_dead_worker_is_ended_by_the_next_one(
    start, work, model, traces, lost_database, monkeypatch, activity
):
    async def die(*_arguments):
        """The process is gone: nothing more is written."""

    monkeypatch.setattr(runtime, "_give_up", die)
    run = await start()
    with pytest.raises(TransientTaskError):
        await work(run)
    (dead,) = await traces(run)
    # Each step was written before the next one started.
    assert dead["status"] == "RUNNING"
    assert [step[1] for step in tree(dead)] == ["load_document", "assess"]
    await work(run)
    dead, alive = await traces(run)
    assert (dead["status"], dead["error_code"]) == ("FAILED", "WORKER_LOST")
    assert alive["status"] == "SUCCEEDED"
    told = await activity(f"/{run}")
    assert told["activity"]["incomplete"] is True
    assert [execution["incomplete"] for execution in told["executions"]] == [True, False]


async def test_a_worker_that_dies_once_it_has_asked(
    data, start, work, model, traces, monkeypatch, activity
):
    """The question is in the checkpoint, and nowhere else."""
    outcome = runtime._outcome

    async def die(*arguments):
        assert (await outcome(*arguments)).status == "WAITING_FOR_REVIEW"
        raise ConnectionError

    async def silent(*_arguments):
        """The process is gone: nothing more is written."""

    run = await start("INCOMPLETE")
    with monkeypatch.context() as crash:
        crash.setattr(runtime, "_outcome", die)
        crash.setattr(runtime, "_give_up", silent)
        with pytest.raises(TransientTaskError):
            await work(run)
    await work(run)
    assert (await data("GET", f"/{run}"))["status"] == "WAITING_FOR_REVIEW"
    dead, alive = await traces(run)
    assert (dead["status"], dead["error_code"]) == ("FAILED", "WORKER_LOST")
    assert (alive["status"], alive["attempt"]) == ("INTERRUPTED", 2)
    assert tree(alive) == [["REVIEW", "CLARIFICATION", "INTERRUPTED", []]]
    told = await activity(f"/{run}")
    assert [execution["incomplete"] for execution in told["executions"]] == [True, False]


async def test_a_message_delivered_twice_is_one_execution(start, model, traces, work):
    run = await start()
    await work_together([run, run])
    await work(run)
    assert [trace["status"] for trace in await traces(run)] == ["SUCCEEDED"]


async def test_parallel_runs_do_not_mix(start, model, traces, db):
    runs = [await start() for _ in range(4)]
    await work_together(runs)
    for run in runs:
        (trace,) = await traces(run)
        assert [step[1] for step in tree(trace)] == ["load_document", "assess", "summarize"]
        assert len(trace["spans"]) == 9


async def test_a_cancelled_run_and_a_slow_one(data, start, work, model, stub, traces, limits):
    run = await start()

    def cancelled(request):
        asyncio.run(elsewhere("UPDATE agent_runs SET status = 'CANCELLED', finished_at = now()"))
        return review_model(request)

    stub.model = cancelled
    await work(run)
    (trace,) = await traces(run)
    assert (trace["status"], trace["error_code"]) == ("CANCELLED", None)

    def slow(request):
        time.sleep(7)
        return review_model(request)

    stub.model = slow
    limits(agent_timeout_seconds=5)
    late = await start()
    await work(late)
    (trace,) = await traces(late)
    assert (trace["status"], trace["error_code"]) == ("FAILED", "TIMEOUT")
    called = next(span for span in trace["spans"] if span["kind"] == "MODEL")
    assert called["status"] == "CANCELLED"


async def test_a_refused_answer_has_the_code_of_its_failure(start, work, model, stub, traces, db):
    stub.model = lambda _request: {"content": "not the format, with a secret"}
    run = await start()
    await work(run)
    (trace,) = await traces(run)
    assert (trace["status"], trace["error_code"]) == ("FAILED", "LLM_INVALID_OUTPUT")
    failed = {span["kind"]: span["error_code"] for span in trace["spans"] if span["error_code"]}
    assert failed == {"STEP": "LLM_INVALID_OUTPUT", "MODEL": "LLM_INVALID_OUTPUT"}
    assert "secret" not in json.dumps(trace, default=str)


async def test_too_many_spans_are_counted_not_kept(
    start, work, model, traces, monkeypatch, activity
):
    monkeypatch.setattr(store, "MAX_SPANS", 4)
    run = await start()
    await work(run)
    (trace,) = await traces(run)
    assert trace["status"] == "SUCCEEDED"
    assert (len(trace["spans"]), trace["dropped_spans"]) == (4, 5)
    # Whoever is kept has its parents.
    kept = {span["id"] for span in trace["spans"]}
    assert {span["parent_id"] for span in trace["spans"]} <= kept | {None}
    (execution,) = (await activity(f"/{run}"))["executions"]
    assert (execution["incomplete"], execution["droppedSpans"]) == (True, 5)


async def test_a_run_goes_on_without_its_trace(data, start, work, model, traces, monkeypatch):
    async def broken(*_arguments):
        raise SQLAlchemyError("password=hunter2")

    monkeypatch.setattr(store, "_write", broken)
    run = await start()
    await work(run)
    assert (await data("GET", f"/{run}"))["status"] == "COMPLETED"
    (trace,) = await traces(run)
    assert (trace["status"], trace["spans"], trace["dropped_spans"]) == ("SUCCEEDED", [], 9)


async def test_no_content_is_recorded(db, data, start, work, model, stub):
    run = await start("INCOMPLETE")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]
    answer = {"reviewId": review["id"], "answer": {"text": "synthetic-answer-77"}}
    await data("POST", f"/{run}/resume", answer)
    await work(run)
    rows = await db.fetch(
        "SELECT t::text FROM agent_traces t UNION SELECT s::text FROM agent_spans s"
    )
    told = " ".join(row[0] for row in rows)
    assert "ask_clarification" in told
    for hidden in (
        "usual room",
        "synthetic-answer-77",
        "About the workshop",
        "Room",
        "You summarise",
        API_KEY,
    ):
        assert hidden not in told
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]


async def test_old_traces_go_and_the_runs_stay(db, start, work, model, traces):
    old, recent = await start(), await start()
    await work(old)
    await db.execute("UPDATE agent_traces SET started_at = now() - interval '31 days'")
    # Each execution erases what is too old, and so does a worker that starts.
    await work(recent)
    assert (await traces(old), len(await traces(recent))) == ([], 1)
    assert await db.fetchval("SELECT count(*) FROM agent_spans") == 9
    assert await db.fetchval("SELECT count(*) FROM agent_runs") == 2


async def test_a_trace_that_nobody_will_end_is_ended(db, start, work, model, traces, monkeypatch):
    monkeypatch.setattr(tasks.run_agent, "apply_async", lambda *_, **__: None)
    run, busy = await start(), await start()
    for of in (run, busy):
        await work(of)
    await db.execute(
        "UPDATE agent_traces SET status = 'RUNNING', ended_at = NULL,"
        " started_at = now() - CASE WHEN run_id = $1 THEN interval '1 hour' ELSE '1 minute' END",
        UUID(run),
    )
    await asyncio.to_thread(tasks.recover_agents.run)
    assert (await traces(run))[0]["error_code"] == "WORKER_LOST"
    # Its worker may only be about to say so.
    assert (await traces(busy))[0]["status"] == "RUNNING"


async def test_a_deleted_project_leaves_no_trace(db, data, api, work, model, queue):
    project, other = str(uuid4()), str(uuid4())
    for of in (project, other):
        body = {
            "id": str(uuid4()),
            "workflow": "DOCUMENT_REVIEW",
            "parameters": {"document": "COMPLETE"},
        }
        await data("POST", "", body, projectId=of)
        await work(queue[-1])
    assert (await api("DELETE", projectId=project)).status_code == 200
    left = await db.fetch(
        "SELECT r.project_id, count(s.id) FROM agent_traces t JOIN agent_runs r ON r.id = t.run_id"
        " JOIN agent_spans s ON s.trace_id = t.id GROUP BY 1"
    )
    assert [tuple(row) for row in left] == [(UUID(other), 9)]
    assert await db.fetchval("SELECT count(*) FROM agent_spans") == 9


async def test_an_erased_run_stops_without_a_failure(db, start, work, model, monkeypatch, caplog):
    flush = store.flush

    async def erased(database, recorder: Recorder):
        await elsewhere("DELETE FROM agent_runs")
        await flush(database, recorder)

    monkeypatch.setattr(store, "flush", erased)
    await work(await start())
    assert await db.fetchval("SELECT count(*) FROM agent_traces") == 0
    assert "Agent run failed" not in caplog.text


async def test_a_fallback_is_one_question_and_several_requests(
    start, work, model, add_model, call, stub, traces, activity
):
    other = await add_model({"id": model["providerId"]}, "gpt-4.1-mini")
    profile = {"version": 1, "primaryModelId": model["id"], "fallbackModelId": other["id"]}
    limits = {"maxOutputTokens": 4_000, "maxRetries": 0}
    assert (await call("PUT", "profiles/FAST", profile | limits)).status_code == 200
    stub.model = lambda request: (
        {"status": 503} if request["model"] == "gpt-4.1" else review_model(request)
    )
    run = await start()
    await work(run)
    (trace,) = await traces(run)
    ((kind, name, status, inside),) = tree(trace)[1][3]
    assert (kind, name, status) == ("MODEL", "FAST", "SUCCEEDED")
    # The context is built again for the second model: its limit and its rights are its own.
    assert [child[0] for child in inside] == ["SKILL", "CONTEXT", "CONTEXT"]

    (execution,) = (await activity(f"/{run}"))["executions"]
    (first, *_) = [span["calls"] for span in execution["spans"] if span["kind"] == "MODEL"]
    assert [(one["model"], one["errorCode"], one["fallbackUsed"]) for one in first] == [
        ("gpt-4.1", "UNAVAILABLE", False),
        ("gpt-4.1-mini", None, True),
    ]
