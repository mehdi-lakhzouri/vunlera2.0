"""The routes of the analyses: start, follow, cancel, decide. As backend-next calls them."""

import asyncio
from dataclasses import replace
from typing import Any
from uuid import uuid4

import pytest

from app.modules.agent_harness import lifecycle
from tests.integration.agent_harness.conftest import ACTOR, checkpoints
from tests.integration.validation.conftest import (
    NO_SNIFF,
    POWERED_BY,
    SQL_INJECTION,
    UNSUPPORTED,
    conclude,
    escalate,
    read,
)

PROVEN = (read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1"))
ESCALATED = (read("EVIDENCE"), read("EXCHANGE", "E1"), escalate(contradicting=["E1"]))


@pytest.fixture
def allowed(app, agent):
    """The API reads the settings of its own process. The model of the tests is outside."""

    def change(**values: Any) -> None:
        settings = app.state.resources.settings.model_copy(update=values)
        app.state.resources = replace(app.state.resources, settings=settings)

    change(agent_cloud_confidential_data=True)
    return change


@pytest.fixture
def start(allowed, ask, queue):
    async def send(finding: str, status: int = 202, **claims: Any) -> Any:
        return await ask("POST", finding, body={"id": str(uuid4())}, status=status, **claims)

    return send


@pytest.fixture
def analysed(start, ask, work):
    """Started, then done by a worker."""

    async def run(finding: str) -> dict[str, Any]:
        begun = await start(finding)
        await work(begun["id"])
        return await ask("GET", finding, f"/{begun['id']}")

    return run


async def test_an_analysis_is_started_followed_and_read(
    recorded, plays, start, ask, work, queue, db
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    empty = await ask("GET", finding)
    assert empty == {"category": "SECURITY_HEADERS", "blocker": None, "items": []}

    begun = await start(finding)
    assert queue == [begun["id"]]
    assert (begun["status"], begun["findingId"], begun["requestedBy"]) == ("QUEUED", finding, ACTOR)
    assert (begun["startedAt"], begun["finishedAt"], begun["analysis"]) == (None, None, None)
    await work(begun["id"])

    done = await ask("GET", finding, f"/{begun['id']}")
    assert done["status"] == "COMPLETED"
    analysis = done["analysis"]
    assert (analysis["proposedVerdict"], analysis["reviewStatus"]) == (
        "TRUE_POSITIVE",
        "NOT_REQUIRED",
    )
    assert [one["reference"] for one in analysis["supporting"]] == ["E1"]
    assert [one["source"] for one in analysis["consulted"]] == ["EVIDENCE", "EXCHANGE"]
    assert (await ask("GET", finding))["items"] == [done]
    # A proposal decides nothing.
    assert await db.fetchval("SELECT review_state::text FROM findings") == "UNREVIEWED"


async def test_the_history_keeps_each_analysis(recorded, plays, analysed, ask):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    first = await analysed(finding)
    plays(read("EVIDENCE"), conclude("INCONCLUSIVE"))
    second = await analysed(finding)
    listed = (await ask("GET", finding))["items"]
    assert [one["id"] for one in listed] == [second["id"], first["id"]]


# Why it cannot start


async def test_what_is_not_supported_is_told_before_any_run(seen, start, ask, queue, stub):
    finding = await seen(plugin_id=UNSUPPORTED)
    overview = await ask("GET", finding)
    assert (overview["category"], overview["blocker"]) == (None, "NOT_SUPPORTED")
    assert "does not support" in await start(finding, status=409)
    assert (queue, stub.requests) == ([], [])


async def test_without_a_model_it_says_so(seen, ask, queue):
    finding = await seen(plugin_id=NO_SNIFF)
    assert (await ask("GET", finding))["blocker"] == "NO_MODEL"
    told = await ask("POST", finding, body={"id": str(uuid4())}, status=409)
    assert told == "No model can serve the REASONING profile."
    assert queue == []


@pytest.mark.parametrize(
    ("values", "policy", "blocker"),
    [
        ({"agent_cloud_confidential_data": False}, True, "CONFIDENTIAL"),
        ({}, False, "AI_DISABLED"),
    ],
)
async def test_a_configuration_that_forbids_it_is_told(
    seen, allowed, start, ask, db, queue, values, policy, blocker
):
    finding = await seen(plugin_id=NO_SNIFF)
    assert (await ask("GET", finding))["blocker"] is None
    allowed(**values)
    await db.execute("UPDATE ai_policies SET enabled = $1", policy)
    assert (await ask("GET", finding))["blocker"] == blocker
    await start(finding, status=409)
    assert queue == []


async def test_one_analysis_at_a_time(recorded, plays, start, ask, work):
    finding, other = [await recorded(rule, "Server: old") for rule in (NO_SNIFF, POWERED_BY)]
    plays(*ESCALATED)
    begun = await start(finding)
    # Another finding does not wait for this one.
    await start(other)
    assert "already running" in await start(finding, status=409)
    await work(begun["id"])
    assert "waits for your decision" in await start(finding, status=409)
    await ask("POST", finding, f"/{begun['id']}/cancel")
    await start(finding)


async def test_two_requests_at_once_start_one_run(seen, start, db):
    finding = await seen(plugin_id=NO_SNIFF)

    async def attempt() -> bool:
        try:
            await start(finding)
        except AssertionError:
            return False
        return True

    begun = await asyncio.gather(*(attempt() for _ in range(5)))
    assert sorted(begun) == [False] * 4 + [True]
    assert await db.fetchval("SELECT count(*) FROM agent_runs") == 1


async def test_a_broker_that_is_down_leaves_nothing_running(seen, start, ask, monkeypatch, queue):
    def down(_run_id: object) -> None:
        raise ConnectionError

    monkeypatch.setattr("app.modules.agent_harness.router._enqueue", down)
    finding = await seen(plugin_id=NO_SNIFF)
    await start(finding, status=503)
    [failed] = (await ask("GET", finding))["items"]
    assert (failed["status"], failed["errorCode"]) == ("FAILED", "NOT_QUEUED")


# Cancel


async def test_a_queued_analysis_is_cancelled(seen, start, ask, work, stub):
    finding = await seen(plugin_id=NO_SNIFF)
    begun = await start(finding)
    cancelled = await ask("POST", finding, f"/{begun['id']}/cancel")
    assert (cancelled["status"], cancelled["analysis"]) == ("CANCELLED", None)
    # The message is still in the queue.
    await work(begun["id"])
    assert stub.requests == []
    assert "already ended" in await ask("POST", finding, f"/{begun['id']}/cancel", status=409)


async def test_a_proposal_that_waits_goes_away_with_its_run(recorded, plays, analysed, ask, db):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*ESCALATED)
    waiting = await analysed(finding)
    assert waiting["analysis"]["reviewStatus"] == "PENDING"
    cancelled = await ask("POST", finding, f"/{waiting['id']}/cancel")
    assert (cancelled["status"], cancelled["analysis"]) == ("CANCELLED", None)
    for table in ("finding_analyses", "agent_memories"):
        assert await db.fetchval(f"SELECT count(*) FROM {table}") == 0, table
    assert await checkpoints(db) == 0
    decided = {"verdict": "TRUE_POSITIVE"}
    told = await ask("POST", finding, f"/{waiting['id']}/review", decided, status=409)
    assert "proposed nothing" in told


async def test_an_analysis_that_ended_keeps_its_proposal(recorded, plays, analysed, ask):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    done = await analysed(finding)
    await ask("POST", finding, f"/{done['id']}/cancel", status=409)
    assert await ask("GET", finding, f"/{done['id']}") == done


# A person decides


@pytest.mark.parametrize(
    ("verdict", "status"), [("TRUE_POSITIVE", "VALIDATED"), ("FALSE_POSITIVE", "CORRECTED")]
)
async def test_a_person_decides_about_a_proposal(
    recorded, plays, analysed, ask, db, queue, verdict, status
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    done = await analysed(finding)
    queue.clear()
    person = str(uuid4())
    body = {"verdict": verdict, "comment": " Checked with password=hunter2. "}
    reviewed = await ask("POST", finding, f"/{done['id']}/review", body, actorId=person)
    analysis = reviewed["analysis"]
    # The proposal stays as it was.
    decided = {
        "reviewStatus": "REVIEWED",
        "reviewedVerdict": verdict,
        "reviewComment": "Checked with password=[REDACTED]",
        "reviewedBy": person,
        "reviewedAt": analysis["reviewedAt"],
    }
    assert analysis == done["analysis"] | decided
    assert queue == []
    found = await db.fetchrow("SELECT review_state::text, severity::text FROM findings")
    assert found["review_state"] == verdict
    memory = await db.fetchrow("SELECT * FROM agent_memories WHERE reviewed_by IS NOT NULL")
    assert (memory["status"], str(memory["reviewed_by"])) == (status, person)

    # Only once: another decision needs another analysis.
    again = {"verdict": "INCONCLUSIVE"}
    told = await ask("POST", finding, f"/{done['id']}/review", again, status=409)
    assert "already decided" in told
    assert await db.fetchval("SELECT review_state::text FROM findings") == verdict


async def test_two_people_at_once_decide_once(recorded, plays, analysed, ask, db):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    done = await analysed(finding)

    async def decide(verdict: str) -> bool:
        try:
            await ask("POST", finding, f"/{done['id']}/review", {"verdict": verdict})
        except AssertionError:
            return False
        return True

    verdicts = ["TRUE_POSITIVE", "FALSE_POSITIVE", "INCONCLUSIVE"]
    decided = await asyncio.gather(*map(decide, verdicts))
    assert sum(decided) == 1
    kept = await db.fetchrow(
        "SELECT reviewed_verdict::text, review_state::text FROM finding_analyses"
        " JOIN findings ON findings.id = finding_id"
    )
    assert kept[0] == kept[1] == verdicts[decided.index(True)]


async def test_the_answer_of_a_person_ends_the_run_that_waits(
    recorded, plays, analysed, ask, work, queue, db
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*ESCALATED)
    waiting = await analysed(finding)
    assert waiting["status"] == "WAITING_FOR_REVIEW"
    queue.clear()
    body = {"verdict": "FALSE_POSITIVE", "comment": "An old page."}
    answered = await ask("POST", finding, f"/{waiting['id']}/review", body)
    assert (answered["status"], queue) == ("QUEUED", [waiting["id"]])
    await ask("POST", finding, f"/{waiting['id']}/review", body, status=409)
    await work(waiting["id"])
    ended = await ask("GET", finding, f"/{waiting['id']}")
    assert (ended["status"], ended["analysis"]["reviewedVerdict"]) == (
        "COMPLETED",
        "FALSE_POSITIVE",
    )
    assert ended["analysis"]["proposedVerdict"] == "INCONCLUSIVE"
    assert await db.fetchval("SELECT review_state::text FROM findings") == "FALSE_POSITIVE"


async def test_an_answer_that_cannot_be_queued_is_asked_again(
    recorded, plays, analysed, ask, monkeypatch, db
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*ESCALATED)
    waiting = await analysed(finding)

    def down(_run_id: object) -> None:
        raise ConnectionError

    monkeypatch.setattr("app.modules.agent_harness.router._enqueue", down)
    body = {"verdict": "TRUE_POSITIVE"}
    await ask("POST", finding, f"/{waiting['id']}/review", body, status=503)
    assert (await ask("GET", finding, f"/{waiting['id']}"))["status"] == "WAITING_FOR_REVIEW"
    assert await db.fetchval("SELECT review_state::text FROM findings") == "UNREVIEWED"


async def test_a_proposal_that_waited_too_long_can_still_be_decided(
    recorded, plays, analysed, ask, app, db
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*ESCALATED)
    waiting = await analysed(finding)
    await db.execute("UPDATE agent_runs SET updated_at = now() - interval '8 days'")
    async with app.state.resources.database.sessions.begin() as session:
        assert await lifecycle.recover(session) == []
    late = await ask("GET", finding, f"/{waiting['id']}")
    assert (late["status"], late["analysis"]["reviewStatus"]) == ("TIMEOUT", "PENDING")
    reviewed = await ask("POST", finding, f"/{waiting['id']}/review", {"verdict": "TRUE_POSITIVE"})
    assert reviewed["analysis"]["reviewedVerdict"] == "TRUE_POSITIVE"


async def test_only_a_person_decides_and_only_a_verdict(recorded, plays, analysed, ask):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    done = await analysed(finding)
    path = f"/{done['id']}/review"
    await ask("POST", finding, path, {"verdict": "TRUE_POSITIVE"}, status=400, actorId=None)
    for wrong in ({"verdict": "UNREVIEWED"}, {"verdict": "TRUE_POSITIVE", "by": "me"}, {}):
        await ask("POST", finding, path, wrong, status=400)


# Projects


async def test_nothing_is_reached_from_another_project_or_another_finding(
    recorded, plays, analysed, start, ask
):
    finding, other = [await recorded(rule, "Server: old") for rule in (NO_SNIFF, SQL_INJECTION)]
    plays(*PROVEN)
    done = await analysed(finding)
    project = str(uuid4())
    await ask("GET", finding, projectId=project, status=404)
    await start(finding, projectId=project, status=404)
    verdict = {"verdict": "TRUE_POSITIVE"}
    for wrong in ({"finding": finding, "projectId": project}, {"finding": other}):
        await ask("GET", path=f"/{done['id']}", status=404, **wrong)
        await ask("POST", path=f"/{done['id']}/cancel", status=404, **wrong)
        await ask("POST", path=f"/{done['id']}/review", body=verdict, status=404, **wrong)
    assert (await ask("GET", other))["items"] == []
