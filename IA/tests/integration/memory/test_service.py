"""What may enter the memory, and how it is erased. Without any model."""

import asyncio
from datetime import timedelta
from uuid import UUID, uuid4

import asyncpg
import pytest

from app.modules.agent_harness.tables import AgentRun
from app.modules.memory import service
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.schemas import NewMemory
from app.modules.memory.tables import AgentMemory
from app.modules.tools.catalog import MEMORY_SEARCH
from tests.integration.agent_harness.conftest import ACTOR
from tests.support.tokens import bearer, service_token

PROPOSAL, VALIDATED = MemoryStatus.PROPOSAL, MemoryStatus.VALIDATED


@pytest.fixture
def database(app, client):
    return app.state.resources.database


@pytest.fixture
def keep(database, gateway, place):
    """By a run that a worker holds."""

    async def write(
        *memories: NewMemory,
        project: str | None = place["projectId"],
        answered_by: str | None = None,
    ) -> int:
        held = (await gateway(project)).run
        async with database.sessions.begin() as session:
            run = await session.get_one(AgentRun, held.id)
            run.answered_by = UUID(answered_by) if answered_by else None
            await session.flush()
            return await service.keep(session, run, memories)

    return write


@pytest.fixture
def purge(client, place):
    async def send(path: str, target: str | None = None, project: str = place["projectId"]):
        response = await client.delete(
            f"/api/v1/{path}",
            params={"targetId": target} if target else {},
            headers=bearer(service_token(projectId=project)),
        )
        assert response.status_code == 200, response.text
        return response.json()["data"]["count"]

    return send


async def _count(db) -> int:
    return await db.fetchval("SELECT count(*) FROM agent_memories")


async def test_what_cannot_be_traced_is_left_out(keep, seen, db, caplog):
    caplog.set_level("INFO")
    ours, theirs = await seen(), await seen(project=str(uuid4()))
    alerts = {
        str(row["finding_id"]): row["scan_alert_id"]
        for row in await db.fetch("SELECT * FROM finding_occurrences")
    }
    of_theirs = frozenset({alerts[theirs]})
    for memory, problem in (
        (NewMemory(status=PROPOSAL, summary="A.", finding_id=UUID(theirs)), "UNKNOWN_FINDING"),
        (NewMemory(status=PROPOSAL, summary="B.", finding_id=uuid4()), "UNKNOWN_FINDING"),
        (
            NewMemory(status=PROPOSAL, summary="C.", finding_id=UUID(ours), alert_ids=of_theirs),
            "UNKNOWN_EVIDENCE",
        ),
        (NewMemory(status=VALIDATED, summary="D.", finding_id=UUID(ours)), "NO_REVIEWER"),
    ):
        caplog.clear()
        assert await keep(memory) == 0
        assert problem in caplog.text
    assert await keep(NewMemory(status=PROPOSAL, summary="E."), project=None) == 0
    assert await _count(db) == 0

    evidence = frozenset({alerts[ours]})
    traced = NewMemory(status=VALIDATED, summary="F.", finding_id=UUID(ours), alert_ids=evidence)
    # One that is refused does not cost the others.
    assert (
        await keep(
            traced, NewMemory(status=PROPOSAL, summary="G.", finding_id=uuid4()), answered_by=ACTOR
        )
        == 1
    )
    row = await db.fetchrow("SELECT * FROM agent_memories")
    assert (row["alert_ids"], row["reviewed_by"]) == ([alerts[ours]], UUID(ACTOR))


@pytest.mark.parametrize(
    "change",
    [
        "status = 'VALIDATED'",
        "reviewed_by = gen_random_uuid()",
        "alert_ids = ARRAY[gen_random_uuid()]",
        "expires_at = created_at",
        "run_id = gen_random_uuid()",
        "finding_id = gen_random_uuid()",
    ],
)
async def test_the_database_refuses_it_too(remembered, db, change):
    await remembered("Known.")
    with pytest.raises(asyncpg.IntegrityConstraintViolationError):
        await db.execute(f"UPDATE agent_memories SET {change}")


@pytest.mark.parametrize("table", ["agent_memories", "agent_runs"])
async def test_a_memory_and_its_run_are_of_the_project(gateway, remembered, db, table):
    """Either one is enough to refuse it."""
    await remembered("Known.")
    tools = await gateway()
    assert (await tools.call(MEMORY_SEARCH)).data.total == 1
    of_the_memory = "SELECT run_id FROM agent_memories"
    which = f"WHERE id IN ({of_the_memory})" if table == "agent_runs" else ""
    await db.execute(f"UPDATE {table} SET project_id = gen_random_uuid() {which}")
    assert (await tools.call(MEMORY_SEARCH)).data.total == 0


async def test_the_longest_memories_fit_in_a_result(gateway, remembered):
    for n in range(9):
        await remembered(f"{n}{'🙂' * 499}")
    found = (await (await gateway()).call(MEMORY_SEARCH)).data
    assert (len(found.items), found.total) == (8, 9)


async def test_one_memory_can_be_erased(database, remembered, db, place):
    wrong, right = await remembered("Wrong."), await remembered("Right.")

    async def erase(project: str) -> int:
        async with database.sessions.begin() as session:
            return await service.erase(session, UUID(project), AgentMemory.id == wrong)

    assert await erase(str(uuid4())) == 0
    assert await erase(place["projectId"]) == 1
    assert [row["id"] for row in await db.fetch("SELECT id FROM agent_memories")] == [right]


async def test_the_deletion_of_a_project_erases_its_memory(purge, seen, remembered, db):
    other = str(uuid4())
    await remembered("Ours, of a finding.", finding=await seen())
    await remembered("Ours.", "VALIDATED")
    await remembered("Theirs.", project=other)
    # The two calls of backend-next, at the same moment.
    await asyncio.gather(purge("scans"), purge("agent-runs"))
    assert [row["summary"] for row in await db.fetch("SELECT summary FROM agent_memories")] == [
        "Theirs."
    ]
    assert await db.fetchval("SELECT count(*) FROM agent_runs") == 1


async def test_the_deletion_of_a_target_erases_what_is_about_its_findings(
    purge, seen, remembered, db, place
):
    await remembered("Of a finding.", finding=await seen())
    await remembered("Of the project.")
    assert await purge("scans", str(uuid4())) == 0
    assert await _count(db) == 2
    await purge("scans", place["targetId"])
    assert await db.fetchval("SELECT summary FROM agent_memories") == "Of the project."


async def test_the_purges_never_wait_for_each_other(purge, db, place):
    """Each one meets the memories through its own rows, in the opposite order."""
    project, target = place["projectId"], place["targetId"]
    for _ in range(3):
        await db.execute(
            "INSERT INTO findings (project_id, target_id, source, fingerprint, plugin_id,"
            " alert_ref, url, title, severity, confidence, first_seen_at, last_seen_at)"
            " SELECT $1, $2, 'ZAP', n::text, 1, '1', 'https://shop.example.com/', 'XSS', 'HIGH',"
            " 'MEDIUM', now(), now() FROM generate_series(1, 3000) n",
            *(project, target),
        )
        await db.execute(
            "INSERT INTO agent_runs (id, workflow, workflow_version, project_id, parameters,"
            " status, result, finished_at) SELECT gen_random_uuid(), 'X', n, $1, '{}',"
            " 'COMPLETED', '{}', now() FROM generate_series(1, 3000) n",
            project,
        )
        await db.execute(
            "INSERT INTO agent_memories (project_id, finding_id, run_id, status, summary, sha256,"
            " alert_ids, created_at, expires_at) SELECT $1, f.id, r.id, 'PROPOSAL', 'A.', 'a',"
            " '{}', now(), now() + interval '1 day' FROM findings f JOIN agent_runs r"
            " ON r.workflow_version = 3001 - f.fingerprint::int",
            project,
        )
        assert await _count(db) == 3000
        await asyncio.gather(purge("scans"), purge("agent-runs"))
        assert await _count(db) == 0


async def test_a_run_that_ends_during_a_purge(keep, purge, seen, db, caplog):
    """Whoever is first, nothing of the project stays and nobody fails."""
    finding = UUID(await seen())
    memories = [
        NewMemory(status=PROPOSAL, summary=f"{n}.", finding_id=finding if n % 2 else None)
        for n in range(10)
    ]
    await asyncio.gather(
        purge("scans"),
        purge("agent-runs"),
        *(keep(*memories) for _ in range(3)),
        return_exceptions=True,
    )
    await purge("agent-runs")
    assert await _count(db) == 0
    assert "deadlock" not in caplog.text


async def test_expired_memories_of_every_project_go(keep, remembered, db):
    await remembered("Old.", project=str(uuid4()), age=timedelta(days=91))
    assert await keep(NewMemory(status=PROPOSAL, summary="New.")) == 1
    assert await db.fetchval("SELECT summary FROM agent_memories") == "New."
