"""What the list of the findings tells about the agent, and the decisions without it."""

import asyncio
from typing import Any
from uuid import uuid4

import pytest

from app.ai.errors import LlmError, LlmErrorCode
from app.ai.service import LlmService
from app.modules.agent_harness import model_gateway
from app.workers.tasks import run_agent
from tests.integration.agent_harness.conftest import ACTOR
from tests.integration.validation.conftest import (
    NO_SNIFF,
    POWERED_BY,
    SQL_INJECTION,
    UNSUPPORTED,
    conclude,
    escalate,
    read,
)
from tests.support.tokens import bearer, service_token

PROVEN = (read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1"))
LEFT_OPEN = (read("EVIDENCE"), conclude("INCONCLUSIVE"))
ESCALATED = (read("EVIDENCE"), read("EXCHANGE", "E1"), escalate(contradicting=["E1"]))


@pytest.fixture
def listed(client, place):
    async def search(path: str = "/search", **query: Any) -> dict[str, Any]:
        response = await client.post(
            f"/api/v1/findings{path}",
            json={"targetIds": [place["targetId"]]} | query,
            headers=bearer(service_token(actorId=ACTOR)),
        )
        assert response.status_code == 200, response.text
        return response.json()["data"]

    return search


@pytest.fixture
def told(listed):
    """Of one finding: its state, the verdict of the agent, and the run behind the state."""

    async def of(finding: str) -> tuple[str, str | None, str | None]:
        [item] = (await listed(ids=[finding]))["items"]
        return item["analysisState"], item["aiVerdict"], item["analysisId"]

    return of


@pytest.fixture
def begin(agent, ask, queue):
    async def start(finding: str, **fields: Any) -> str:
        body = {"id": str(uuid4())} | fields
        return (await ask("POST", finding, body=body, status=202))["id"]

    return start


async def test_the_list_follows_the_agent(recorded, plays, begin, ask, work, told):
    finding = await recorded(NO_SNIFF, "Server: old")
    assert await told(finding) == ("NOT_ANALYSED", None, None)
    plays(*PROVEN)
    first = await begin(finding)
    assert await told(finding) == ("IN_PROGRESS", None, first)
    await work(first)
    assert await told(finding) == ("ANALYSED", "TRUE_POSITIVE", first)

    # The verdict stays while another run is busy, and when it is stopped.
    second = await begin(finding)
    assert await told(finding) == ("IN_PROGRESS", "TRUE_POSITIVE", second)
    await ask("POST", finding, f"/{second}/cancel")
    assert await told(finding) == ("ANALYSED", "TRUE_POSITIVE", first)

    plays(*ESCALATED)
    third = await begin(finding)
    await work(third)
    assert await told(finding) == ("WAITING_FOR_REVIEW", "INCONCLUSIVE", third)


async def test_a_run_that_failed_is_told_beside_the_earlier_verdict(
    recorded, plays, begin, work, told, db
):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    await work(await begin(finding))
    failed = await begin(finding)
    await db.execute("UPDATE ai_policies SET enabled = false")
    await work(failed)
    assert await told(finding) == ("FAILED", "TRUE_POSITIVE", failed)


async def test_what_is_not_supported_is_told_in_the_list(seen, told):
    finding = await seen(plugin_id=UNSUPPORTED)
    assert await told(finding) == ("NOT_SUPPORTED", None, None)


async def test_the_list_and_the_figures_are_narrowed(recorded, seen, plays, begin, work, listed):
    proven, left_open, untouched = [
        await recorded(rule, "Server: old") for rule in (NO_SNIFF, POWERED_BY, SQL_INJECTION)
    ]
    unknown = await seen(plugin_id=UNSUPPORTED)
    plays(*PROVEN)
    await work(await begin(proven))
    plays(*LEFT_OPEN)
    await work(await begin(left_open))

    for query, expected in [
        ({"aiVerdict": "TRUE_POSITIVE"}, {proven}),
        ({"aiVerdict": "INCONCLUSIVE"}, {left_open}),
        ({"aiVerdict": "FALSE_POSITIVE"}, set()),
        ({"analysisState": "ANALYSED"}, {proven, left_open}),
        ({"analysisState": "NOT_ANALYSED"}, {untouched}),
        ({"analysisState": "NOT_SUPPORTED"}, {unknown}),
        ({"analysisState": "IN_PROGRESS"}, set()),
        ({"analysisState": "ANALYSED", "aiVerdict": "INCONCLUSIVE"}, {left_open}),
        ({"ids": [proven, unknown]}, {proven, unknown}),
        ({"ids": [proven], "targetIds": [str(uuid4())]}, set()),
    ]:
        found = await listed(**query)
        assert {item["id"] for item in found["items"]} == expected, query
        assert found["total"] == (await listed("/stats", **query))["total"] == len(expected)


async def test_a_used_up_budget_is_told_before_any_run(seen, begin, ask, db):
    finding = await seen(plugin_id=NO_SNIFF)
    await begin(finding)
    await db.execute("UPDATE ai_policies SET daily_budget_usd = 0")
    other = await seen(plugin_id=POWERED_BY)
    assert (await ask("GET", other))["blocker"] == "BUDGET_EXCEEDED"
    refused = await ask("POST", other, body={"id": str(uuid4())}, status=409)
    assert refused == "The AI budget is used up."


# Many runs


async def test_one_of_many_waits_behind_everything_else(seen, begin, monkeypatch, queue):
    sent: list[dict[str, Any]] = []
    monkeypatch.setattr(run_agent, "apply_async", lambda **options: sent.append(options))
    finding = await seen(plugin_id=NO_SNIFF)
    run = await begin(finding, last=True)
    # The fixture stands for the ordinary way.
    assert queue == []
    assert (sent[0]["args"], sent[0]["priority"]) == ((run,), 9)


async def test_a_run_waits_for_its_turn_when_the_policy_is_busy(
    recorded, plays, begin, work, told, monkeypatch
):
    monkeypatch.setattr(model_gateway, "_WAIT_SECONDS", 0)
    real, refusals = LlmService.complete_structured, [2]

    async def busy(self: LlmService, *arguments: Any) -> Any:
        if refusals[0]:
            refusals[0] -= 1
            raise LlmError(LlmErrorCode.TOO_MANY_REQUESTS, "Too many AI requests in one minute.")
        return await real(self, *arguments)

    monkeypatch.setattr(LlmService, "complete_structured", busy)
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    run = await begin(finding)
    await work(run)
    assert await told(finding) == ("ANALYSED", "TRUE_POSITIVE", run)


async def test_a_run_does_not_wait_for_ever(recorded, plays, begin, work, ask, monkeypatch):
    monkeypatch.setattr(model_gateway, "_WAIT_AT_MOST", 0)

    async def busy(self: LlmService, *_: Any) -> Any:
        raise LlmError(LlmErrorCode.TOO_MANY_REQUESTS, "Too many AI requests in one minute.")

    monkeypatch.setattr(LlmService, "complete_structured", busy)
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*PROVEN)
    run = await begin(finding)
    await work(run)
    failed = await ask("GET", finding, f"/{run}")
    assert (failed["status"], failed["errorCode"]) == ("FAILED", "LLM_TOO_MANY_REQUESTS")


# A person decides without the agent


@pytest.fixture
def decide(client, place):
    async def send(finding: str, body: Any = None, status: int = 200, **claims: Any) -> Any:
        response = await client.request(
            "POST" if body else "GET",
            f"/api/v1/findings/{finding}/reviews",
            json=body,
            headers=bearer(
                service_token(**({"projectId": place["projectId"], "actorId": ACTOR} | claims))
            ),
        )
        assert response.status_code == status, response.text
        answered = response.json()
        return answered["data"]["items"] if status < 400 else answered["error"]["message"]

    return send


async def test_a_finding_without_support_is_decided_by_a_person(seen, decide, db, listed):
    finding = await seen(plugin_id=UNSUPPORTED)
    assert await decide(finding) == []
    before = dict(await db.fetchrow("SELECT * FROM findings"))
    [first] = await decide(finding, {"verdict": "TRUE_POSITIVE", "comment": " token=hunter2 "})
    assert first == {
        "verdict": "TRUE_POSITIVE",
        "comment": "token=[REDACTED]",
        "reviewedBy": ACTOR,
        "reviewedAt": first["reviewedAt"],
        "analysisId": None,
    }
    # Only its state changes, and the agent said nothing.
    after = dict(await db.fetchrow("SELECT * FROM findings"))
    assert after == before | {"review_state": "TRUE_POSITIVE"}
    [item] = (await listed())["items"]
    assert (item["reviewState"], item["aiVerdict"]) == ("TRUE_POSITIVE", None)

    # A person may change their mind: both decisions stay.
    decided = await decide(finding, {"verdict": "FALSE_POSITIVE"})
    assert [one["verdict"] for one in decided] == ["FALSE_POSITIVE", "TRUE_POSITIVE"]
    assert await db.fetchval("SELECT review_state::text FROM findings") == "FALSE_POSITIVE"


async def test_every_decision_is_in_one_history(recorded, plays, begin, work, ask, decide):
    finding = await recorded(NO_SNIFF, "Server: old")
    await decide(finding, {"verdict": "INCONCLUSIVE"})
    plays(*PROVEN)
    run = await begin(finding)
    await work(run)
    await ask("POST", finding, f"/{run}/review", {"verdict": "TRUE_POSITIVE"})
    history = await decide(finding)
    assert [(one["verdict"], one["analysisId"]) for one in history] == [
        ("TRUE_POSITIVE", run),
        ("INCONCLUSIVE", None),
    ]


async def test_a_question_of_the_agent_is_answered_first(recorded, plays, begin, work, decide, db):
    finding = await recorded(NO_SNIFF, "Server: old")
    plays(*ESCALATED)
    await work(await begin(finding))
    refused = await decide(finding, {"verdict": "TRUE_POSITIVE"}, status=409)
    assert "waits for your decision" in refused
    assert await db.fetchval("SELECT count(*) FROM finding_reviews") == 0


async def test_only_a_person_of_the_project_decides(seen, decide, db):
    finding = await seen(plugin_id=UNSUPPORTED)
    verdict = {"verdict": "TRUE_POSITIVE"}
    await decide(finding, verdict, status=400, actorId=None)
    await decide(finding, verdict, status=404, projectId=str(uuid4()))
    await decide(finding, status=404, projectId=str(uuid4()))
    await decide(finding, {"verdict": "UNREVIEWED"}, status=400)
    assert await db.fetchval("SELECT count(*) FROM finding_reviews") == 0


async def test_the_state_is_the_last_of_two_decisions_at_once(seen, decide, db):
    finding = await seen(plugin_id=UNSUPPORTED)
    verdicts = ("TRUE_POSITIVE", "FALSE_POSITIVE", "INCONCLUSIVE")
    await asyncio.gather(*(decide(finding, {"verdict": verdict}) for verdict in verdicts))
    history = await decide(finding)
    assert len(history) == 3
    state = await db.fetchval("SELECT review_state::text FROM findings")
    assert state == history[0]["verdict"]
