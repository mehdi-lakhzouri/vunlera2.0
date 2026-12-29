"""Real worker processes, and a real broker. The model and LangSmith stay stubs."""

import asyncio
from collections.abc import Callable

import pytest

from tests.integration.agent_harness.conftest import review_model, run_body, step_of
from tests.integration.tracing.conftest import KEY
from tests.support.langsmith_stub import LangSmithStub, langsmith_stub
from tests.support.processes import running, wait_until

CELERY = ("celery", "-A", "app.workers.celery_app", "worker")


@pytest.fixture
def remote():
    with langsmith_stub() as stub:
        yield stub


@pytest.fixture
def worker(tmp_path, remote: LangSmithStub):
    env = {
        "LOG_FORMAT": "json",
        "LOG_LEVEL": "INFO",
        "LANGSMITH_EXPORT": "true",
        "LANGSMITH_API_KEY": KEY,
        "STUB_LANGSMITH_URL": remote.url,
        "WORKER_RETRY_BACKOFF_SECONDS": "1",
        "WORKER_RETRY_BACKOFF_MAX_SECONDS": "1",
    }

    def start(name: str, *options: str):
        log = tmp_path / f"{name}.log"
        command = (*CELERY, "-I", "tests.support.local_langsmith", "-n", f"{name}@test", *options)
        return running(log, *command, **env), log

    return start


async def eventually(condition: Callable[[], bool], what: str) -> None:
    await asyncio.to_thread(wait_until, condition, what, 60)


async def test_the_exports_never_wait_in_front_of_the_agents(data, model, worker, remote, db):
    """LangSmith is down, then absent: the agents answer all the same."""

    async def ended(run: str) -> None:
        async with asyncio.timeout(60):
            while (await data("GET", f"/{run}"))["status"] != "COMPLETED":  # noqa: ASYNC110
                await asyncio.sleep(0.2)

    agents, log = worker("agents")
    with agents:
        for _ in range(2):
            await ended((await data("POST", "", run_body()))["id"])
        # Its worker leaves the exports alone, whatever waits.
        assert remote.received == []
        assert "telemetry.export" not in log.read_text("utf-8").replace("not_queued", "")

        remote.statuses = [503, 202]
        exports, sent = worker("telemetry", "-Q", "vunlera-ai.telemetry", "--concurrency", "1")
        with exports:
            await eventually(lambda: len(remote.batches) == 3, "the exports")
            await eventually(
                lambda: sent.read_text("utf-8").count('"telemetry.exported"') == 2, "the log"
            )
            # It takes neither a run nor the recovery of ZAP.
            assert "agents." not in sent.read_text("utf-8")
            assert "zap.recover" not in sent.read_text("utf-8")
            await ended((await data("POST", "", run_body()))["id"])
            await eventually(lambda: len(remote.batches) == 4, "the last export")
    states = await db.fetch("SELECT export_status::text FROM agent_traces")
    assert [row[0] for row in states] == ["SENT"] * 3
    for written in (log, sent):
        assert KEY not in written.read_text("utf-8")


async def test_a_killed_worker_leaves_a_trace_that_says_so(data, model, stub, worker, traces):
    stub.model = lambda request: (
        review_model(request) | {"delay": 20 if step_of(request) == "summarize" else 0}
    )
    victim, _ = worker("victim")
    with victim as process:
        run = (await data("POST", "", run_body()))["id"]
        await eventually(lambda: len(stub.requests) == 2, "the second call to the model")
        process.kill()
    stub.model = review_model
    (dead,) = await traces(run)
    assert dead["status"] == "RUNNING"
    following, _ = worker("next")
    with following:
        async with asyncio.timeout(90):
            while (await data("GET", f"/{run}"))["status"] != "COMPLETED":  # noqa: ASYNC110
                await asyncio.sleep(0.2)
    dead, alive = await traces(run)
    assert (dead["status"], dead["error_code"]) == ("FAILED", "WORKER_LOST")
    assert (alive["status"], alive["attempt"]) == ("SUCCEEDED", 2)
    steps = [[s["name"] for s in of["spans"] if s["kind"] == "STEP"] for of in (dead, alive)]
    assert steps == [["load_document", "assess"], ["summarize"]]
