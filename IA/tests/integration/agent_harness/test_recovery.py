"""Workers that die, messages delivered twice, and what stays in the database."""

import asyncio
from uuid import UUID, uuid4

import asyncpg
import pytest
from billiard.exceptions import WorkerLostError
from celery import signals
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langsmith.utils import tracing_is_enabled
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row

from app.modules.agent_harness import lifecycle
from app.modules.agent_harness.enums import RunStatus
from app.modules.agent_harness.model_gateway import ModelGateway
from app.workers import tasks
from app.workers.celery_app import TransientTaskError
from tests.integration.agent_harness.conftest import checkpoints, step_of, work_together
from tests.support.environment import RUNTIME_URL, TEST_ADMIN_URL


async def _status(data, run) -> str:
    return (await data("GET", f"/{run}"))["status"]


@pytest.fixture
def recover(monkeypatch):
    """What `agents.recover` delivers again."""

    async def run() -> list[str]:
        sent: list[str] = []
        monkeypatch.setattr(
            tasks.run_agent, "apply_async", lambda args, **_options: sent.append(args[0])
        )
        await asyncio.to_thread(tasks.recover_agents.run)
        return sent

    return run


async def test_a_message_delivered_twice_runs_once(data, start, work, model, stub):
    run = await start()
    await work_together([run, run])
    await work(run)
    assert await _status(data, run) == "COMPLETED"
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]


async def test_parallel_runs_share_nothing(data, start, model):
    documents = {"COMPLETE": "COMPLETED", "INCOMPLETE": "WAITING_FOR_REVIEW"}
    runs = {await start(document): document for document in [*documents] * 2}
    await work_together([*runs])
    for run, document in runs.items():
        found = await data("GET", f"/{run}")
        assert found["status"] == documents[document]
        assert (found["result"] is None) == (document == "INCOMPLETE")


@pytest.fixture
def lost_database(monkeypatch):
    """The connection breaks once, when the run asks for the summary."""
    ask, broken = ModelGateway.ask, []

    async def fail_once(self, profile, context, schema):
        if "summarise a document" in context.task and not broken:
            broken.append(True)
            raise ConnectionError("password=hunter2")
        return await ask(self, profile, context, schema)

    monkeypatch.setattr(ModelGateway, "ask", fail_once)


async def test_an_interrupted_run_goes_on_from_its_checkpoint(
    db, data, start, work, model, stub, lost_database, recover
):
    run = await start()
    with pytest.raises(TransientTaskError) as caught:
        await work(run)
    assert str(caught.value) == "ConnectionError"
    assert await _status(data, run) == "RUNNING"
    assert await checkpoints(db) > 0

    assert await recover() == [run]
    await work(run)
    assert await _status(data, run) == "COMPLETED"
    # The document was assessed, and paid, once.
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]
    assert await db.fetchval("SELECT attempts FROM agent_runs") == 2


async def test_an_interruption_changes_nothing_in_what_the_model_reads(
    data, start, work, model, stub, lost_database, recover
):
    interrupted = await start()
    with pytest.raises(TransientTaskError):
        await work(interrupted)
    await recover()
    await work(interrupted)
    await work(await start())
    first, again = stub.requests[:2], stub.requests[2:]
    assert [step_of(request) for request in again] == ["assess", "summarize"]
    assert [request["messages"] for request in first] == [request["messages"] for request in again]


async def test_a_recovery_without_a_database_is_tried_again(monkeypatch):
    async def lost(_session):
        raise ConnectionError("password=hunter2")

    monkeypatch.setattr(lifecycle, "recover", lost)
    with pytest.raises(TransientTaskError) as caught:
        await asyncio.to_thread(tasks.recover_agents.run)
    assert str(caught.value) == "ConnectionError"


async def test_a_run_that_ended_without_saying_so_is_not_run_again(
    db, data, start, work, model, stub, monkeypatch
):
    """The worker died between the last checkpoint and the end of the run."""
    move, calls = lifecycle.move, []

    async def die(session, status: RunStatus, *where, **values):
        if status is RunStatus.COMPLETED and not calls:
            calls.append(status)
            raise ConnectionError
        return await move(session, status, *where, **values)

    monkeypatch.setattr(lifecycle, "move", die)
    run = await start()
    with pytest.raises(TransientTaskError):
        await work(run)
    await work(run)
    assert await _status(data, run) == "COMPLETED"
    assert len(stub.requests) == 2


async def test_an_answer_is_never_given_to_another_question(db, data, start, work, model, stub):
    """The worker died after it asked, and before it said so: the old answer is still there."""
    run = await start("INCOMPLETE")
    await work(run)
    await db.execute(
        "UPDATE agent_runs SET status = 'RUNNING', answer = '{\"text\": \"Old\"}',"
        " review = jsonb_set(review, '{id}', '\"another\"')"
    )
    await work(run)
    found = await data("GET", f"/{run}")
    assert (found["status"], found["review"]["kind"]) == ("WAITING_FOR_REVIEW", "CLARIFICATION")
    assert len(stub.requests) == 1


async def test_a_run_does_not_start_for_ever(db, data, start, work, model, stub):
    run = await start()
    await db.execute("UPDATE agent_runs SET status = 'RUNNING', attempts = 3")
    await work(run)
    found = await data("GET", f"/{run}")
    assert (found["status"], found["errorCode"]) == ("FAILED", "WORKER_LOST")
    assert stub.requests == []


async def test_a_new_version_does_not_continue_an_old_run(api, db, data, start, work, model):
    run = await start("INCOMPLETE")
    await work(run)
    await db.execute("UPDATE agent_runs SET workflow_version = 99")
    review = (await data("GET", f"/{run}"))["review"]
    answer = {"reviewId": review["id"], "answer": {"text": "Hi"}}
    # Refused before the worker: the run can still be read, and cancelled.
    assert (await api("POST", f"/{run}/resume", answer)).status_code == 409
    assert (await data("GET", f"/{run}"))["review"] == review

    # The worker checks too: the API may already be newer than it, or older.
    await db.execute("UPDATE agent_runs SET status = 'QUEUED'")
    await work(run)
    found = await data("GET", f"/{run}")
    assert (found["status"], found["errorCode"]) == ("FAILED", "WORKFLOW_CHANGED")
    assert await checkpoints(db) == 0


async def test_an_unexpected_failure_tells_nothing(db, data, start, work, model, monkeypatch):
    async def fail(*_arguments):
        raise RuntimeError("the text of a document")

    monkeypatch.setattr(ModelGateway, "ask", fail)
    run = await start()
    await work(run)
    found = await data("GET", f"/{run}")
    assert (found["status"], found["errorCode"]) == ("FAILED", "INTERNAL")
    assert await checkpoints(db) == 0


async def test_nothing_is_kept_longer_than_needed(db, data, start, work, model, recover):
    old, recent = await start("INCOMPLETE"), await start("INCOMPLETE")
    await work(old)
    await work(recent)
    await db.execute(
        "UPDATE agent_runs SET updated_at = now() - interval '8 days' WHERE id = $1", UUID(old)
    )
    await db.execute(
        "INSERT INTO checkpoints (thread_id, checkpoint_id, checkpoint) VALUES ($1, '1', '{}')",
        str(uuid4()),
    )
    assert await recover() == []
    assert await _status(data, old) == "TIMEOUT"
    assert await _status(data, recent) == "WAITING_FOR_REVIEW"
    threads = await db.fetch("SELECT DISTINCT thread_id FROM checkpoints")
    kept = await db.fetchval("SELECT thread_id::text FROM agent_runs WHERE id = $1", UUID(recent))
    assert [row["thread_id"] for row in threads] == [kept]


async def test_the_states_are_not_sent_to_langsmith(start, work, model, monkeypatch):
    monkeypatch.setenv("LANGSMITH_TRACING", "true")
    monkeypatch.setenv("LANGSMITH_ENDPOINT", "http://127.0.0.1:9")
    seen: list[object] = []

    async def look(*_arguments):
        seen.append(tracing_is_enabled())
        raise RuntimeError

    monkeypatch.setattr(ModelGateway, "ask", look)
    await work(await start())
    assert seen == [False]


@pytest.mark.parametrize(
    ("error", "expected"), [(WorkerLostError("signal 9"), 1), (ValueError("no"), 0)]
)
def test_a_killed_process_asks_for_a_recovery(monkeypatch, error, expected):
    sent = []
    monkeypatch.setattr(tasks.recover_agents, "apply_async", lambda **options: sent.append(options))
    signals.task_failure.send(
        sender=tasks.run_agent, task_id="1", exception=error, args=(), kwargs={}, einfo=None
    )
    assert len(sent) == expected


COLUMNS = """
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = $1 AND table_name LIKE 'checkpoint%' ORDER BY 1, 2
"""
INDEXES = """
SELECT tablename, indexname, replace(indexdef, schemaname || '.', '')
FROM pg_indexes WHERE schemaname = $1 AND tablename LIKE 'checkpoint%' ORDER BY 1, 2
"""


async def _set_up_by_langgraph() -> None:
    async with await AsyncConnection[DictRow].connect(
        TEST_ADMIN_URL,
        autocommit=True,
        prepare_threshold=0,
        row_factory=dict_row,
        options="-c search_path=by_langgraph",
    ) as connection:
        await AsyncPostgresSaver(connection).setup()


async def test_our_migration_creates_what_langgraph_expects(db):
    """It fails when an upgrade of LangGraph brings a migration that Alembic does not have."""
    admin = await asyncpg.connect(TEST_ADMIN_URL)
    try:
        await admin.execute("CREATE SCHEMA by_langgraph")
        await asyncio.to_thread(
            lambda: asyncio.run(_set_up_by_langgraph(), loop_factory=asyncio.SelectorEventLoop)
        )
        for query in (COLUMNS, INDEXES):
            assert await admin.fetch(query, "ai") == await admin.fetch(query, "by_langgraph")
        versions = "SELECT v FROM {}.checkpoint_migrations ORDER BY v"
        ours, theirs = [
            await admin.fetch(versions.format(schema)) for schema in ("ai", "by_langgraph")
        ]
        assert ours == theirs
    finally:
        await admin.execute("DROP SCHEMA IF EXISTS by_langgraph CASCADE")
        await admin.close()


async def test_the_application_cannot_change_these_tables(db):
    runtime = await asyncpg.connect(RUNTIME_URL)
    try:
        for sql in ("ALTER TABLE ai.checkpoints ADD COLUMN x int", "DROP TABLE ai.agent_runs"):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await runtime.execute(sql)
    finally:
        await runtime.close()
