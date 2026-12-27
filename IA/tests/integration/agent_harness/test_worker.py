"""A run through the real broker and a real worker process. The model stays a stub."""

import asyncio
import json
import os
import signal
import sys
from pathlib import Path

import pytest

from tests.integration.agent_harness.conftest import (
    checkpoints,
    review_model,
    run_body,
    step_of,
)
from tests.integration.ai.conftest import API_KEY
from tests.support.processes import running, wait_until

WORKER = ("celery", "-A", "app.workers.celery_app", "worker")


@pytest.fixture
def worker(tmp_path):
    env = {"LOG_FORMAT": "json", "LOG_LEVEL": "DEBUG", "LANGSMITH_TRACING": "true"}

    def start(name, **more):
        return running(tmp_path / name, *WORKER, **env, **more), tmp_path / name

    return start


async def _wait(data, run, *statuses):
    async with asyncio.timeout(90):
        while (found := await data("GET", f"/{run}"))["status"] not in statuses:  # noqa: ASYNC110
            await asyncio.sleep(0.2)
    return found


async def test_a_worker_asks_a_person_and_goes_on(data, model, stub, worker):
    process, log = worker("worker.log")
    with process:
        run = (await data("POST", "", run_body("INCOMPLETE")))["id"]
        waiting = await _wait(data, run, "WAITING_FOR_REVIEW", "FAILED")
        answer = {"reviewId": waiting["review"]["id"], "answer": {"text": "synthetic-answer-77"}}
        # At once: the worker may still hold the run.
        await data("POST", f"/{run}/resume", answer)
        ended = await _wait(data, run, "COMPLETED", "FAILED")
        await asyncio.to_thread(
            wait_until, lambda: '"status": "COMPLETED"' in log.read_text("utf-8"), "the log"
        )
    assert ended["result"]["summary"] == "About the workshop."
    assert len(stub.requests) == 2

    content = log.read_text("utf-8")
    for hidden in ("synthetic-answer-77", "usual room", "About the workshop", API_KEY):
        assert hidden not in content
    # On Linux, Celery itself writes a plain line when it is stopped.
    lines = [json.loads(line) for line in content.splitlines() if line.endswith("}")]
    steps = [line for line in lines if line.get("eventType") == "agent.step"]
    assert [step["node_name"] for step in steps] == [
        "load_document",
        "assess",
        "__interrupt__",
        "ask_clarification",
        "summarize",
    ]
    expected = {"run_id", "thread_id", "workflow", "workflow_version", "requestId", "correlationId"}
    assert all(expected | {"durationMs"} <= step.keys() for step in steps)
    answers = [line for line in lines if line.get("eventType") == "agent.model_answered"]
    assert [(line["profile"], line["output_tokens"]) for line in answers] == [("FAST", 500)] * 2


async def _start_and_stop_in_the_summary(data, stub) -> str:
    stub.model = lambda request: (
        review_model(request) | {"delay": 20 if step_of(request) == "summarize" else 0}
    )
    run = (await data("POST", "", run_body()))["id"]
    await asyncio.to_thread(
        wait_until, lambda: len(stub.requests) == 2, "the second call to the model"
    )
    stub.model = review_model
    return run


async def test_the_next_worker_continues_what_a_killed_one_left(db, data, model, stub, worker):
    process, _ = worker("killed.log")
    with process as victim:
        run = await _start_and_stop_in_the_summary(data, stub)
        victim.kill()
    assert (await data("GET", f"/{run}"))["status"] == "RUNNING"
    assert await checkpoints(db) > 0

    process, _ = worker("next.log")
    with process:
        ended = await _wait(data, run, "COMPLETED", "FAILED")
    assert ended["status"] == "COMPLETED"
    # Nobody knows whether the provider billed the call that was cut: it was made again, and
    # its highest cost stays on the books. The step before it did not run again.
    assert [step_of(r) for r in stub.requests] == ["assess", "summarize", "summarize"]
    statuses = await db.fetch("SELECT status::text FROM ai_usage_logs ORDER BY created_at")
    assert [row["status"] for row in statuses] == ["SUCCEEDED", "PENDING", "SUCCEEDED"]
    assert await checkpoints(db) == 0


def _kill_the_children_of(pid: int) -> None:
    children = Path(f"/proc/{pid}/task/{pid}/children").read_text().split()
    assert children, "the worker has no child process"
    for child in children:
        os.kill(int(child), signal.Signals["SIGKILL"])


@pytest.mark.skipif(sys.platform == "win32", reason="the solo pool has no child process")
async def test_a_worker_replaces_its_own_killed_process(data, model, stub, worker):
    """What the system does to a process that takes too much memory."""
    process, _ = worker("worker.log", WORKER_CONCURRENCY="1")
    with process as parent:
        run = await _start_and_stop_in_the_summary(data, stub)
        _kill_the_children_of(parent.pid)
        ended = await _wait(data, run, "COMPLETED", "FAILED")
    assert ended["status"] == "COMPLETED"
    assert [step_of(r) for r in stub.requests] == ["assess", "summarize", "summarize"]
