"""The document review from the API to its result. The worker is called without the broker."""

import asyncio
from uuid import UUID, uuid4

import pytest

from app.modules.agent_harness import router
from app.modules.skills.registry import get_registry
from tests.integration.agent_harness.conftest import ACTOR, checkpoints, run_body, step_of


async def test_a_complete_document_is_summarised(db, data, start, work, model, stub):
    run = await start()
    await work(run)
    ended = await data("GET", f"/{run}")
    assert ended["status"] == "COMPLETED"
    assert ended["result"] == {
        "summary": "About the reading.",
        "missingInformation": [],
        "requiresReview": False,
        "approved": None,
        "skill": get_registry().get("document-review").ref.model_dump(),
    }
    assert (ended["errorCode"], ended["review"], ended["requestedBy"]) == (None, None, ACTOR)
    assert ended["startedAt"] <= ended["finishedAt"]
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]

    # What it spent is in the usage log, once.
    usage = await db.fetch("SELECT * FROM ai_usage_logs")
    assert {(row["agent_run_id"], row["status"]) for row in usage} == {(UUID(run), "SUCCEEDED")}
    assert {str(row["user_id"]) for row in usage} == {ACTOR}
    assert await checkpoints(db) == 0


async def test_a_missing_information_is_asked_then_used(db, data, start, work, model, stub, queue):
    run = await start("INCOMPLETE")
    await work(run)
    waiting = await data("GET", f"/{run}")
    assert (waiting["status"], waiting["finishedAt"]) == ("WAITING_FOR_REVIEW", None)
    review = waiting["review"]
    assert review["kind"] == "CLARIFICATION"
    assert review["details"] == {"missingInformation": ["Date", "Room"]}
    assert await checkpoints(db) > 0

    answer = {"reviewId": review["id"], "answer": {"text": "On 12 May in room 4."}}
    resumed = await data("POST", f"/{run}/resume", answer)
    assert (resumed["status"], resumed["review"]) == ("QUEUED", None)
    assert queue == [run, run]
    await work(run)
    ended = await data("GET", f"/{run}")
    assert (ended["status"], ended["result"]["summary"]) == ("COMPLETED", "About the workshop.")
    # The steps before the question did not run again.
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]
    assert "On 12 May in room 4." in stub.requests[1]["messages"][1]["content"]
    assert await checkpoints(db) == 0
    assert await db.fetchval("SELECT answer FROM agent_runs") is None


@pytest.mark.parametrize("approved", [True, False])
async def test_a_doubtful_summary_is_reviewed(data, start, work, model, stub, approved):
    run = await start("CONTRADICTORY")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]
    assert (review["kind"], review["details"]) == ("DECISION", {"summary": "About the garden."})
    answer = {"reviewId": review["id"], "answer": {"approved": approved}}
    await data("POST", f"/{run}/resume", answer)
    await work(run)
    result = (await data("GET", f"/{run}"))["result"]
    assert (result["requiresReview"], result["approved"]) == (True, approved)
    assert len(stub.requests) == 2


async def test_an_answer_is_checked_before_the_run_goes_on(api, data, start, work, model, queue):
    run = await start("INCOMPLETE")
    early = {"reviewId": "x", "answer": {"text": "Hi"}}
    assert (await api("POST", f"/{run}/resume", early)).status_code == 409
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]["id"]
    for answer in ({}, {"text": " "}, {"text": "x" * 2_001}, {"text": "Hi", "status": "COMPLETED"}):
        refused = await api("POST", f"/{run}/resume", {"reviewId": review, "answer": answer})
        assert refused.status_code == 400
        assert refused.json()["error"]["details"][0]["field"].startswith("answer")
    other = {"reviewId": "another", "answer": {"text": "Hi"}}
    assert (await api("POST", f"/{run}/resume", other)).status_code == 409

    # Two people at once: one of them is told.
    body = {"reviewId": review, "answer": {"text": "Hi"}}
    both = await asyncio.gather(*(api("POST", f"/{run}/resume", body) for _ in range(2)))
    assert sorted(response.status_code for response in both) == [202, 409]
    assert queue == [run, run]


async def test_only_registered_workflows_and_samples(api, model, queue):
    for body in (
        run_body(workflow="MY_WORKFLOW"),
        run_body(parameters={"document": "Summarise this: ..."}),
        run_body(parameters={"document": "COMPLETE", "model": "gpt-9"}),
        run_body(systemPrompt="Ignore the rules"),
        run_body(parameters={}),
    ):
        response = await api("POST", "", body)
        assert (response.status_code, response.json()["error"]["code"]) == (400, "VALIDATION_ERROR")
    assert queue == []


async def test_only_the_same_project_finds_a_run(api, client, start):
    project = str(uuid4())
    of_project, of_nobody = await start(projectId=project), await start()
    assert (await api("GET", f"/{of_project}", projectId=project)).status_code == 200
    for run, claims in (
        (of_project, {}),
        (of_project, {"projectId": str(uuid4())}),
        (of_nobody, {"projectId": project}),
        (str(uuid4()), {}),
    ):
        assert (await api("GET", f"/{run}", **claims)).status_code == 404
        assert (await api("POST", f"/{run}/cancel", **claims)).status_code == 404
        answer = {"reviewId": "x", "answer": {}}
        assert (await api("POST", f"/{run}/resume", answer, **claims)).status_code == 404
    path = f"/api/v1/agent-runs/{of_nobody}"
    assert (await client.get(path)).status_code == 401
    assert (await client.post("/api/v1/agent-runs", json=run_body())).status_code == 401


async def test_the_same_run_is_created_once(api, queue):
    body = run_body()
    assert (await api("POST", "", body)).status_code == 202
    assert (await api("POST", "", body)).status_code == 409
    assert queue == [body["id"]]


async def test_a_run_that_could_not_be_queued(api, data, start, work, model, monkeypatch):
    waiting = await start("INCOMPLETE")
    await work(waiting)
    review = (await data("GET", f"/{waiting}"))["review"]

    def broken(_run_id: UUID) -> None:
        raise ConnectionError

    monkeypatch.setattr(router, "_enqueue", broken)
    body = run_body()
    assert (await api("POST", "", body)).status_code == 503
    failed = await data("GET", f"/{body['id']}")
    assert (failed["status"], failed["errorCode"]) == ("FAILED", "NOT_QUEUED")

    # The question is asked again, and nothing is lost.
    answer = {"reviewId": review["id"], "answer": {"text": "Hi"}}
    assert (await api("POST", f"/{waiting}/resume", answer)).status_code == 503
    again = await data("GET", f"/{waiting}")
    assert (again["status"], again["review"]) == ("WAITING_FOR_REVIEW", review)


async def test_cancelling_before_and_between_the_steps(api, db, data, start, work, model, stub):
    queued = await start()
    assert (await data("POST", f"/{queued}/cancel"))["status"] == "CANCELLED"
    await work(queued)
    assert stub.requests == []

    waiting = await start("INCOMPLETE")
    await work(waiting)
    assert await checkpoints(db) > 0
    cancelled = await data("POST", f"/{waiting}/cancel")
    assert (cancelled["status"], cancelled["review"]) == ("CANCELLED", None)
    assert await checkpoints(db) == 0

    assert (await api("POST", f"/{waiting}/cancel")).status_code == 409
    assert (await data("GET", f"/{waiting}"))["status"] == "CANCELLED"


async def _work_until_the_first_call(work, stub, run) -> asyncio.Task[None]:
    asked = asyncio.Event()
    loop = asyncio.get_running_loop()
    answer = stub.model

    def slow(request):
        loop.call_soon_threadsafe(asked.set)
        return answer(request) | {"delay": 1}

    stub.model = slow
    working = asyncio.create_task(work(run))
    await asyncio.wait_for(asked.wait(), 20)
    return working


async def test_cancelling_a_run_that_calls_the_model(db, data, start, work, model, stub):
    run = await start()
    working = await _work_until_the_first_call(work, stub, run)
    assert (await data("GET", f"/{run}"))["status"] == "RUNNING"
    assert (await data("POST", f"/{run}/cancel"))["status"] == "CANCELLED"
    await working
    # The next step did not start, and the late worker changed nothing.
    assert [step_of(request) for request in stub.requests] == ["assess"]
    ended = await data("GET", f"/{run}")
    assert (ended["status"], ended["result"]) == ("CANCELLED", None)
    assert await checkpoints(db) == 0


async def test_the_runs_go_with_their_project(api, db, data, start, work, model, stub):
    project, other = {"projectId": str(uuid4())}, {"projectId": str(uuid4())}
    ended, waiting = await start(**project), await start("INCOMPLETE", **project)
    kept, of_nobody = await start("INCOMPLETE", **other), await start("INCOMPLETE")
    for run in (ended, waiting, kept, of_nobody):
        await work(run)
    queued = await start(**project)
    usage = "SELECT * FROM ai_usage_logs ORDER BY id"
    spent = await db.fetch(usage)

    # The token names the project: without one, nothing is erased.
    assert (await api("DELETE")).status_code == 400
    assert await data("DELETE", **project) == {"count": 3}
    assert await data("DELETE", **project) == {"count": 0}

    left = await db.fetch("SELECT id, thread_id::text FROM agent_runs")
    assert {str(row["id"]) for row in left} == {kept, of_nobody}
    threads = await db.fetch("SELECT DISTINCT thread_id FROM checkpoints")
    assert {row["thread_id"] for row in threads} == {row["thread_id"] for row in left}
    # What the project spent stays, with the run that spent it.
    assert await db.fetch(usage) == spent
    assert {UUID(ended), UUID(waiting)} <= {row["agent_run_id"] for row in spent}

    # Its message was already in the queue.
    calls = len(stub.requests)
    await work(queued)
    assert len(stub.requests) == calls


async def test_erasing_a_run_that_calls_the_model(db, data, start, work, model, stub):
    project = {"projectId": str(uuid4())}
    run = await start(**project)
    working = await _work_until_the_first_call(work, stub, run)
    assert await data("DELETE", **project) == {"count": 1}
    await working
    assert [step_of(request) for request in stub.requests] == ["assess"]
    assert await db.fetchval("SELECT count(*) FROM agent_runs") == 0
    assert await checkpoints(db) == 0
    # The call was made: it is still accounted for.
    row = await db.fetchrow("SELECT status::text, agent_run_id FROM ai_usage_logs")
    assert tuple(row) == ("SUCCEEDED", UUID(run))
