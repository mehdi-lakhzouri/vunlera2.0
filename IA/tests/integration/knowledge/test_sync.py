"""The update: everything, or nothing."""

import asyncio
from datetime import timedelta
from uuid import uuid4

import asyncpg

from app.modules.knowledge import router
from app.modules.knowledge.index import KnowledgeCollection
from app.workers import tasks
from tests.integration.knowledge.conftest import ACTOR
from tests.support.environment import RUNTIME_URL, TEST_QDRANT_URL
from tests.support.tokens import bearer, service_token


async def collections(qdrant) -> list[str]:
    return [c.name for c in (await qdrant.get_collections()).collections]


async def test_nothing_is_known_at_first(state):
    found = await state()
    assert found["builtAt"] is None
    assert not any(found[flag] for flag in ("running", "waiting", "rebuildNeeded"))
    assert [s["source"] for s in found["sources"]] == [
        "CHEAT_SHEETS",
        "CWE",
        "TOP_10",
        "API_TOP_10",
        "ZAP_ALERTS",
    ]
    assert all(s["version"] is None and s["notice"] and s["licenseUrl"] for s in found["sources"])


async def test_an_update_reads_every_source(known, db, qdrant):
    assert known["builtAt"]
    assert known["finishedAt"]
    assert not any(known[flag] for flag in ("running", "waiting", "rebuildNeeded"))
    assert known["done"] == known["total"] == sum(s["passages"] for s in known["sources"])
    assert await db.fetchval("SELECT count(*) FROM knowledge_passages") == known["total"]
    (name,) = await collections(qdrant)
    assert (await qdrant.count(name)).count == known["total"]
    # PostgreSQL has the texts. Qdrant only says where they are.
    points, _ = await qdrant.scroll(name, limit=100)
    assert {frozenset(point.payload) for point in points} == {
        frozenset({"source", "kind", "document"})
    }


async def test_a_second_update_replaces_the_first(known, update, web, qdrant, db):
    before = await collections(qdrant)
    web.commit = "c" * 40
    guide = web.guides["HTTP_Headers_Cheat_Sheet.md"]
    web.guides["HTTP_Headers_Cheat_Sheet.md"] = guide.replace("tells", "says to")
    found = await update()
    guides = found["sources"][0]
    assert guides["version"] == "c" * 40
    assert (guides["added"], guides["removed"]) == (1, 1)
    after = await collections(qdrant)
    assert len(after) == 1
    assert after != before
    assert await db.fetchval("SELECT count(*) FROM knowledge_passages") == known["total"]


async def test_a_source_that_fails_changes_nothing(known, update, web, qdrant, db):
    before = await collections(qdrant)
    web.faults["cwe.mitre.org"] = 503
    found = await update()
    assert found["error"] == "The documentation of cwe.mitre.org cannot be downloaded."
    assert found["builtAt"] == known["builtAt"]
    assert found["sources"] == known["sources"]
    assert await collections(qdrant) == before
    assert await db.fetchval("SELECT count(*) FROM knowledge_passages") == known["total"]


async def test_a_source_that_loses_most_of_its_passages_is_refused(known, update, web):
    web.weaknesses = web.weaknesses[-1:]
    found = await update()
    assert found["error"].startswith("CWE only gives 1 passages, against 4 before.")
    assert found["builtAt"] == known["builtAt"]


async def test_a_model_that_fails_in_the_middle_leaves_no_trace(
    known, update, stub, qdrant, monkeypatch
):
    monkeypatch.setattr("app.modules.knowledge.sync._BATCH", 5)
    before = await collections(qdrant)
    stub.script({}, {"status": 401})
    found = await update()
    assert found["error"].startswith("The embedding model failed")
    assert 0 < found["done"] < found["total"]
    assert found["builtAt"] == known["builtAt"]
    assert await collections(qdrant) == before


async def test_it_waits_for_its_turn(choose, update, db, monkeypatch):
    """The policy also counts what the others ask."""
    monkeypatch.setattr("app.modules.knowledge.sync._WAIT_SECONDS", 0.05)
    model = await choose()
    await db.execute("UPDATE ai_policies SET max_requests_per_minute = 1")
    await db.execute(
        "INSERT INTO ai_usage_logs (request_id, correlation_id, attempt_number, provider_id,"
        " model_id, estimated_cost_usd, status, fallback_used, created_at) VALUES"
        " (gen_random_uuid(), 'x', 1, $1, $2, 0, 'SUCCEEDED', false, now() - interval '58 s')",
        *(model["providerId"], model["id"]),
    )
    assert (await update())["error"] is None


async def test_large_requests_are_cut(choose, update, stub, db):
    await choose()
    await db.execute("UPDATE ai_policies SET max_tokens_per_request = 150")
    assert (await update())["error"] is None
    assert len(stub.requests) > 2


async def test_two_updates_at_once_are_refused(choose, api, queue, web, alerts, db, state):
    await choose()
    first = await api("POST", "/sync")
    assert first.json()["data"]["waiting"]
    # Nobody took it: the broker may have lost it.
    assert (await api("POST", "/sync")).status_code == 202
    await db.execute("UPDATE knowledge_index SET heartbeat_at = now()")
    refused = await api("POST", "/sync")
    assert refused.status_code == 409
    assert refused.json()["error"]["message"] == "The knowledge is already being updated."
    # A dead worker does not keep its place.
    await db.execute("UPDATE knowledge_index SET heartbeat_at = now() - $1::interval", LOST)
    assert (await state())["error"].startswith("The worker stopped")
    assert (await api("POST", "/sync")).status_code == 202


LOST = timedelta(minutes=11)


async def test_a_replaced_update_stops(choose, api, queue, web, alerts, state):
    await choose()
    await api("POST", "/sync")
    await api("POST", "/sync")
    old, new = queue
    await asyncio.to_thread(tasks.sync_knowledge.run, old)
    assert (await state())["waiting"]
    await asyncio.to_thread(tasks.sync_knowledge.run, new)
    built = (await state())["builtAt"]
    assert built
    # Delivered again.
    await asyncio.to_thread(tasks.sync_knowledge.run, new)
    assert (await state())["builtAt"] == built


async def test_a_replacement_during_the_work_wins(choose, update, qdrant, monkeypatch):
    await choose()
    add = KnowledgeCollection.add

    async def replaced(self, passages, vectors):
        await add(self, passages, vectors)
        # The worker has its own event loop.
        other = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
        await other.execute("UPDATE knowledge_index SET sync_id = $1, heartbeat_at = NULL", uuid4())
        await other.close()

    monkeypatch.setattr(KnowledgeCollection, "add", replaced)
    found = await update()
    assert found["waiting"]
    assert found["builtAt"] is None
    assert await collections(qdrant) == []


async def test_it_needs_a_model(api):
    response = await api("POST", "/sync")
    assert response.status_code == 409
    assert "embedding model" in response.json()["error"]["message"]


async def test_a_broker_that_is_down_is_said(choose, api, state, monkeypatch):
    def down(_sync_id):
        raise ConnectionError("redis://:secret@host")

    monkeypatch.setattr(router, "_enqueue", down)
    await choose()
    response = await api("POST", "/sync")
    assert response.status_code == 503
    assert "secret" not in response.text
    assert (await state())["error"] == "The update could not be queued."


async def test_qdrant_that_is_down_is_said(choose, update, settings, monkeypatch):
    down = settings.model_copy(update={"qdrant_url": "http://127.0.0.1:1"})
    await choose()
    monkeypatch.setattr(tasks, "get_settings", lambda: down)
    assert (await update())["error"] == "Qdrant does not answer."


async def test_another_model_needs_a_new_index(known, choose, update, state, db):
    await choose("another-model")
    assert (await state())["rebuildNeeded"]
    found = await update()
    assert found["error"] is None
    assert not found["rebuildNeeded"]


async def test_somebody_has_to_ask(client, settings):
    assert (await client.get("/api/v1/knowledge")).status_code == 401
    background = bearer(service_token(actorId=None))
    response = await client.post("/api/v1/knowledge/sync", headers=background)
    assert response.status_code == 403


async def test_who_asked_pays_for_it(known, db):
    users = await db.fetch("SELECT DISTINCT user_id FROM ai_usage_logs")
    assert [str(row["user_id"]) for row in users] == [ACTOR]


def test_the_tests_never_reach_another_qdrant():
    assert not TEST_QDRANT_URL.endswith(":6333")
