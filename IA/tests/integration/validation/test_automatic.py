"""The analyses that a scan starts by itself, once it has ended."""

import json
from uuid import UUID

import pytest

from app.modules.agent_harness import router
from app.modules.validation.automatic import analyse_findings
from tests.integration.agent_harness.conftest import ACTOR
from tests.integration.validation.conftest import NO_SNIFF, SQL_INJECTION, UNSUPPORTED

ALL = {"maxFindings": None}
SERIOUS = {"plugin_id": SQL_INJECTION, "name": "SQL Injection", "risk": "HIGH"}
SURE = {"plugin_id": NO_SNIFF, "name": "Header", "risk": "LOW", "confidence": "HIGH", "param": "a"}
UNSURE = SURE | {"confidence": "LOW", "param": "b"}
OTHER = {"plugin_id": UNSUPPORTED, "name": "Command", "risk": "HIGH"}


@pytest.fixture
def last(monkeypatch) -> list[str]:
    """What would go to the worker, behind everything else."""
    sent: list[str] = []
    monkeypatch.setattr(router, "_enqueue_last", lambda run_id: sent.append(str(run_id)))
    return sent


@pytest.fixture
def ends(app, db, stored, link, last, queue):
    """A scan ends with these alerts. Says what it tells about its analyses."""

    async def run(*alerts: dict, asked: dict | None = ALL, status: str = "COMPLETED"):
        scan: UUID = await stored(*alerts, status=status)
        await link(scan)
        await db.execute(
            "UPDATE scans SET auto_analysis = $2, started_by = $3 WHERE id = $1",
            scan,
            asked and json.dumps({"max_findings": asked["maxFindings"]}),
            ACTOR,
        )
        await analyse_findings(app.state.resources, scan)
        assert queue == []
        summary = json.loads(await db.fetchval("SELECT summary FROM scans WHERE id = $1", scan))
        # The rest of the summary stays.
        assert "partial" in summary
        return summary.get("analysis")

    return run


@pytest.fixture
def started(db):
    """The findings that have an analysis, in the order of their runs."""

    async def of() -> list[tuple[int, str]]:
        rows = await db.fetch(
            "SELECT f.plugin_id, f.param FROM agent_runs r"
            " JOIN findings f ON f.id::text = r.parameters->>'finding_id' ORDER BY r.created_at"
        )
        return [tuple(row) for row in rows]

    return of


async def test_all_the_findings_the_most_serious_first(agent, ends, started, last, db):
    told = await ends(UNSURE, OTHER, SURE, SERIOUS)
    # The one that the agent does not support is not counted.
    assert told == {"started": 3, "left": 0, "blocker": None}
    assert await started() == [(SQL_INJECTION, "q"), (NO_SNIFF, "a"), (NO_SNIFF, "b")]
    runs = await db.fetch("SELECT id, status::text, requested_by FROM agent_runs")
    assert {(run["status"], str(run["requested_by"])) for run in runs} == {("QUEUED", ACTOR)}
    assert {str(run["id"]) for run in runs} == {*last}
    assert len(last) == 3


async def test_a_maximum(agent, ends, started):
    told = await ends(UNSURE, SURE, SERIOUS, asked={"maxFindings": 1})
    assert told == {"started": 1, "left": 2, "blocker": None}
    assert await started() == [(SQL_INJECTION, "q")]


async def test_nothing_starts_without_being_asked(agent, ends, last):
    assert await ends(SERIOUS, asked=None) is None
    assert last == []


@pytest.mark.parametrize("status", ["CANCELLED", "FAILED", "TIMEOUT"])
async def test_nothing_starts_after_a_scan_that_did_not_complete(agent, ends, last, status):
    assert await ends(SERIOUS, status=status) is None
    assert last == []


async def test_what_was_analysed_or_decided_is_left_alone(agent, ends, last, db):
    alerts = [SERIOUS, SURE, UNSURE, UNSURE | {"param": "c"}]
    assert (await ends(*alerts))["started"] == 4

    async def ended(param: str, status: str, error: str | None = None) -> None:
        await db.execute(
            "UPDATE agent_runs SET status = $2, error_code = $3, finished_at = now(),"
            " result = $4"
            " WHERE parameters->>'finding_id' = (SELECT id::text FROM findings WHERE param = $1)",
            param,
            status,
            error,
            None if error else "{}",
        )

    # One was analysed, a person decided about another, one failed, and the last one still waits.
    await ended("q", "COMPLETED")
    await db.execute(
        "INSERT INTO finding_analyses (run_id, finding_id, category, proposed_verdict, termination,"
        " proposal, versions) SELECT r.id, f.id, 'SQL_INJECTION', 'INCONCLUSIVE', 'CONCLUDED',"
        " '{}', '{}' FROM agent_runs r JOIN findings f ON f.id::text = r.parameters->>'finding_id'"
        " WHERE f.param = 'q'"
    )
    await ended("a", "FAILED", "INTERNAL_ERROR")
    await db.execute("UPDATE findings SET review_state = 'FALSE_POSITIVE' WHERE param = 'a'")
    await ended("b", "FAILED", "INTERNAL_ERROR")
    last.clear()
    assert await ends(*alerts) == {"started": 1, "left": 0, "blocker": None}
    assert len(last) == 1


async def test_an_agent_that_cannot_start_is_told(ends, last, db):
    told = await ends(SERIOUS, SURE)
    assert told["started"] == 0
    assert told["left"] == 2
    assert told["blocker"] in {"NO_MODEL", "AI_DISABLED"}
    assert last == []
    assert await db.fetchval("SELECT count(*) FROM agent_runs") == 0


async def test_a_queue_that_does_not_answer_is_told(agent, ends, monkeypatch, db):
    def broken(_run_id: UUID) -> None:
        raise ConnectionError

    monkeypatch.setattr(router, "_enqueue_last", broken)
    # After `ends` has set its own.
    told = await ends(SERIOUS, SURE)
    assert told == {"started": 0, "left": 2, "blocker": "UNAVAILABLE"}
    # Not asked for again and again: the first refusal is enough.
    assert await db.fetchval("SELECT status::text FROM agent_runs") == "FAILED"


async def test_a_failure_never_reaches_the_scan(agent, ends, monkeypatch, db):
    async def broken(*_: object) -> None:
        raise RuntimeError

    monkeypatch.setattr("app.modules.validation.automatic.requests.agent_blocker", broken)
    assert await ends(SERIOUS) is None
    assert await db.fetchval("SELECT status::text FROM scans") == "COMPLETED"
