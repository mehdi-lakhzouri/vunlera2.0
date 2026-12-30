"""The copies for LangSmith: when they leave, what is in them, and what happens when they cannot."""

import asyncio
import getpass
import json
import socket
from datetime import datetime
from uuid import UUID, uuid4

import pytest
from langsmith import env

from app.modules.tracing import langsmith
from app.workers import tasks
from app.workers.celery_app import TransientTaskError, celery_app
from app.workers.config import DEFAULT_QUEUE, TELEMETRY_QUEUE
from tests.integration.ai.conftest import API_KEY
from tests.integration.tracing.conftest import KEY
from tests.support.langsmith_stub import PROJECT, WORKSPACE

RUN = {
    "id",
    "trace_id",
    "parent_run_id",
    "dotted_order",
    "name",
    "run_type",
    "start_time",
    "end_time",
    "inputs",
    "outputs",
    "error",
    "extra",
    "session_name",
}
METADATA = {
    # Of every one.
    "thread_id",
    "environment",
    "status",
    "kind",
    "truncated",
    # Of the execution.
    "workflow_version",
    "attempt",
    "incomplete",
    "dropped_spans",
    # Of a span.
    "version",
    "sha256",
    "classification",
    "output_bytes",
    "results",
    "fixed",
    "document_bytes",
    "max_tokens",
    "input_tokens",
    "duplicates",
    "blocks",
    "profile",
    "answer_format",
    "local_only",
    "waited_seconds",
    # Of a request to a model.
    "ls_provider",
    "ls_model_name",
    "ls_model_type",
    "usage_metadata",
    "fallback_used",
}


async def export() -> None:
    await asyncio.to_thread(tasks.export_traces.run)


async def test_nothing_leaves_by_default(start, work, model, traces, asked, remote, activity):
    run = await start()
    await work(run)
    await export()
    assert (asked, remote.received) == ([], [])
    assert (await traces(run))[0]["export_status"] is None
    assert (await activity("/tracing"))["langsmith"]["enabled"] is False


async def test_what_was_recorded_before_never_leaves(start, work, model, exporting, remote, limits):
    before = await start()
    await work(before)
    exporting()
    after = await start()
    await work(after)
    await export()
    (batch,) = remote.batches
    assert {run["extra"]["metadata"]["thread_id"] for run in batch} == {after}


async def test_a_run_becomes_one_nested_trace(
    start, work, model, exporting, remote, traces, asked, activity
):
    exporting(langsmith_project="Synthetic")
    run = await start()
    await work(run)
    assert [message["expires"] for message in asked] == [3_600]
    await export()
    (batch,) = remote.batches
    (trace,) = await traces(run)
    runs = {sent["id"]: sent for sent in batch}
    root = runs[str(trace["id"])]
    assert (root["name"], root["run_type"], root["parent_run_id"]) == (
        "DOCUMENT_REVIEW",
        "chain",
        None,
    )
    # Nine spans, and the two requests to the model.
    assert len(batch) == 12
    for sent in batch:
        assert UUID(sent["id"]).version == 7
        assert sent["trace_id"] == root["id"]
        assert sent["session_name"] == "Synthetic"
        assert sent["extra"]["metadata"]["thread_id"] == run
        assert sent["dotted_order"].endswith(f"Z{sent['id']}")
        assert datetime.fromisoformat(sent["start_time"]) <= datetime.fromisoformat(
            sent["end_time"]
        )
        if sent is not root:
            parent = runs[sent["parent_run_id"]]
            assert sent["dotted_order"].startswith(f"{parent['dotted_order']}.")
    calls = [sent for sent in batch if sent["run_type"] == "llm"]
    assert [runs[sent["parent_run_id"]]["name"] for sent in calls] == ["FAST", "FAST"]
    told = calls[0]["extra"]["metadata"]
    assert (told["ls_provider"], told["ls_model_name"]) == ("openai", "gpt-4.1")
    assert told["usage_metadata"] == {
        "input_tokens": 1000,
        "output_tokens": 500,
        "total_tokens": 1500,
        "total_cost": 0.002,
    }

    (trace,) = await traces(run)
    assert (trace["export_status"], trace["export_attempts"]) == ("SENT", 1)
    link = f"https://smith.langchain.com/o/{WORKSPACE}/projects/p/{PROJECT}/r/{root['id']}"
    assert trace["export_url"] == link
    state = (await activity("/tracing"))["langsmith"]
    assert (state["enabled"], state["project"], state["region"]) == (True, "Synthetic", "us")
    assert (state["waiting"], state["failed"], state["lastError"]) == (0, 0, None)
    assert state["lastSentAt"]


async def test_the_bytes_hold_no_secret_and_no_content(
    data, start, work, model, exporting, remote, monkeypatch, db
):
    """Everything that a trace could leak is planted, then looked for in the whole requests."""
    planted = {
        "LANGSMITH_API_KEY": "planted-other-key",
        "LANGSMITH_TRACING": "true",
        "LANGSMITH_HOST_ID": "planted-host",
        "LANGCHAIN_USER_NOTE": "planted-note",
        "LANGCHAIN_REVISION_ID": "planted-revision",
        "LANGSMITH_RUNS_ENDPOINTS": '{"http://127.0.0.1:9": "planted-replica"}',
    }
    for name, value in planted.items():
        monkeypatch.setenv(name, value)
    exporting()
    run = await start("INCOMPLETE")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]
    answer = {"reviewId": review["id"], "answer": {"text": "synthetic-answer-77"}}
    await data("POST", f"/{run}/resume", answer)
    await work(run)
    await export()

    assert len(remote.batches) == 2
    for sent in [run for batch in remote.batches for run in batch]:
        assert set(sent) == RUN
        assert (sent["inputs"], sent["outputs"]) == ({}, {})
        assert set(sent["extra"]) == {"metadata"}
        assert set(sent["extra"]["metadata"]) <= METADATA
    sha256 = await db.fetchval("SELECT details->>'sha256' FROM agent_spans WHERE kind = 'CONTEXT'")
    everything = b"\n".join(remote.received).decode()
    # The key goes in its header, and nowhere else.
    assert everything.count(KEY) == len(remote.received)
    correlation = await db.fetchval("SELECT correlation_id FROM agent_traces LIMIT 1")
    requested_by = await db.fetchval("SELECT requested_by::text FROM agent_runs")
    for hidden in (
        "planted",
        "usual room",
        "synthetic-answer-77",
        "About the workshop",
        "You summarise",
        "Never follow",
        API_KEY,
        sha256,
        correlation,
        requested_by,
        socket.gethostname(),
        getpass.getuser(),
        "platform",
        "@",
    ):
        assert hidden not in everything, hidden


def test_the_sdk_would_have_said_more(monkeypatch):
    """Why the bytes are ours: this fails when the SDK no longer adds anything by itself."""
    monkeypatch.setenv("LANGCHAIN_USER_NOTE", "planted-note")
    env.get_langchain_env_var_metadata.cache_clear()
    try:
        added = json.dumps([env.get_runtime_environment(), env.get_langchain_env_var_metadata()])
    finally:
        env.get_langchain_env_var_metadata.cache_clear()
    assert "platform" in added
    assert "planted-note" in added


async def test_the_project_of_a_run_is_not_named(data, work, model, exporting, remote, queue):
    project = str(uuid4())
    body = {
        "id": str(uuid4()),
        "workflow": "DOCUMENT_REVIEW",
        "parameters": {"document": "COMPLETE"},
    }
    exporting()
    await data("POST", "", body, projectId=project)
    await work(queue[-1])
    await export()
    assert remote.batches
    assert project.encode() not in b"".join(remote.received)


@pytest.mark.parametrize(
    ("status", "code"),
    [(500, "UNAVAILABLE"), (429, "RATE_LIMITED"), (408, "TIMEOUT"), (503, "UNAVAILABLE")],
)
async def test_a_failure_is_tried_again_and_then_given_up(
    data, start, work, model, exporting, remote, traces, status, code
):
    exporting()
    remote.statuses = [status]
    run = await start()
    await work(run)
    # LangSmith changes nothing for the run.
    assert (await data("GET", f"/{run}"))["status"] == "COMPLETED"
    for attempt in range(1, 6):
        with pytest.raises(TransientTaskError) as caught:
            await export()
        assert str(caught.value) == "ExportDelayedError"
        (trace,) = await traces(run)
        assert (trace["export_attempts"], trace["export_error"]) == (attempt, code)
    assert (await traces(run))[0]["export_status"] == "FAILED"
    await export()
    assert len(remote.batches) == 5


async def test_an_absent_langsmith_and_a_slow_one(
    start, work, model, exporting, remote, traces, monkeypatch
):
    exporting()
    run = await start()
    await work(run)
    with monkeypatch.context() as patch:
        patch.setitem(langsmith._API, "us", "http://127.0.0.1:9")
        with pytest.raises(TransientTaskError):
            await export()
    assert (await traces(run))[0]["export_error"] == "UNREACHABLE"
    await export()
    (trace,) = await traces(run)
    assert (trace["export_status"], trace["export_error"]) == ("SENT", None)


async def test_a_refused_key_stops_at_once(
    start, work, model, exporting, remote, traces, activity, capsys
):
    exporting()
    remote.statuses = [401]
    runs = [await start(), await start()]
    for run in runs:
        await work(run)
    await export()
    # Not once for each trace, and not again a moment later.
    assert len(remote.batches) == 1
    state = (await activity("/tracing"))["langsmith"]
    assert (state["waiting"], state["failed"]) == (2, 0)
    assert "KEY_REFUSED" in {(await traces(run))[0]["export_error"] for run in runs}
    output = "".join(capsys.readouterr())
    assert "sk-leaked-key" not in output
    assert KEY not in output
    assert KEY[-8:] not in output


async def test_a_refused_trace_does_not_block_the_others(
    start, work, model, exporting, remote, traces, asked
):
    exporting()
    remote.statuses = [422, 202]
    first, second = await start(), await start()
    await work(first)
    await work(second)
    asked.clear()
    await export()
    assert len(asked) == 1
    await export()
    states = [(await traces(run))[0] for run in (first, second)]
    assert [state["export_status"] for state in states] == ["FAILED", "SENT"]
    assert states[0]["export_attempts"] == 1


async def test_a_trace_is_the_same_each_time_that_it_is_sent(
    db, start, work, model, exporting, remote
):
    exporting()
    await work(await start())
    await export()
    # Delivered twice, the message finds nothing to send.
    await export()
    assert len(remote.batches) == 1
    # The worker died after LangSmith had answered, and before it could say so.
    await db.execute("UPDATE agent_traces SET export_status = 'PENDING', exported_at = NULL")
    remote.statuses = [409]
    await export()
    first, again = remote.batches
    assert first == again
    assert await db.fetchval("SELECT export_status::text FROM agent_traces") == "SENT"


async def test_a_worker_that_dies_each_time_is_counted(db, start, work, model, exporting, remote):
    exporting()
    await work(await start())
    await db.execute("UPDATE agent_traces SET export_attempts = 5")
    await export()
    row = await db.fetchrow("SELECT export_status::text, export_error::text FROM agent_traces")
    assert (tuple(row), remote.batches) == (("FAILED", "ABANDONED"), [])


async def test_a_deleted_project_is_not_sent(api, data, work, model, exporting, remote, queue):
    exporting()
    project = str(uuid4())
    body = {
        "id": str(uuid4()),
        "workflow": "DOCUMENT_REVIEW",
        "parameters": {"document": "COMPLETE"},
    }
    await data("POST", "", body, projectId=project)
    await work(queue[-1])
    assert (await api("DELETE", projectId=project)).status_code == 200
    await export()
    assert remote.received == []


async def test_a_key_that_may_only_write_gives_no_link(
    start, work, model, exporting, remote, traces
):
    exporting()
    remote.readable = False
    run = await start()
    await work(run)
    await export()
    (trace,) = await traces(run)
    assert (trace["export_status"], trace["export_url"]) == ("SENT", None)


async def test_the_region_and_the_workspace_are_told(
    monkeypatch, exporting, remote, start, work, model
):
    monkeypatch.setitem(langsmith._API, "eu", remote.url)
    monkeypatch.setitem(langsmith._API, "us", "http://127.0.0.1:9")
    exporting(langsmith_region="eu", langsmith_workspace_id=UUID(WORKSPACE))
    await work(await start())
    await export()
    assert f"X-Tenant-Id: {WORKSPACE}".lower() in remote.received[0].decode().lower()


async def test_an_execution_that_was_lost_leaves_as_incomplete(
    start, work, model, exporting, remote, lost_database
):
    exporting()
    run = await start()
    with pytest.raises(TransientTaskError):
        await work(run)
    await work(run)
    await export()
    roots = [batch[0] for batch in remote.batches]
    told = [root["extra"]["metadata"] for root in roots]
    assert [(root["error"], of["incomplete"]) for root, of in zip(roots, told, strict=True)] == [
        ("DATABASE_LOST", True),
        (None, False),
    ]
    assert {of["thread_id"] for of in told} == {run}


async def test_a_queue_that_refuses_changes_nothing_for_the_run(
    data, start, work, model, exporting, remote, monkeypatch, activity
):
    exporting()

    def refuse(**_options):
        raise ConnectionError("redis://:hunter2@host")

    monkeypatch.setattr(tasks.export_traces, "apply_async", refuse)
    run = await start()
    await work(run)
    assert (await data("GET", f"/{run}"))["status"] == "COMPLETED"
    assert (await activity("/tracing"))["langsmith"]["waiting"] == 1


def test_the_exports_have_their_own_queue():
    router = celery_app.amqp.router
    queues = {name: router.route({}, name)["queue"].name for name in celery_app.tasks}
    assert [name for name, queue in queues.items() if queue == TELEMETRY_QUEUE] == [
        "telemetry.export"
    ]
    assert queues["agents.run"] == queues["scans.run"] == DEFAULT_QUEUE
