"""What an administrator reads. backend-next checks who asks."""

import json
from uuid import uuid4

from tests.integration.tracing.conftest import KEY


async def test_the_runs_are_listed_the_most_recent_first(start, work, model, activity):
    assert await activity() == {"items": [], "total": 0}
    done, waiting, queued = await start(), await start("INCOMPLETE"), await start()
    await work(done)
    await work(waiting)
    page = await activity()
    assert (page["total"], [run["id"] for run in page["items"]]) == (3, [queued, waiting, done])
    first = page["items"][2]
    assert (first["status"], first["executions"], first["questions"]) == ("COMPLETED", 1, 0)
    assert (first["calls"], first["totalTokens"], first["costUsd"]) == (2, 3000, 0.004)
    assert first["durationMs"] > 0
    assert first["incomplete"] is False
    assert page["items"][1]["questions"] == 1
    # Nothing happened yet.
    assert (page["items"][0]["executions"], page["items"][0]["calls"]) == (0, 0)

    second = await activity("?page=2&limit=1")
    assert (second["total"], [run["id"] for run in second["items"]]) == (3, [waiting])
    asked = await activity("?status=WAITING_FOR_REVIEW")
    assert [run["id"] for run in asked["items"]] == [waiting]
    for wrong in ("?limit=101", "?page=0", "?status=OTHER", "?projectId=1"):
        await activity(wrong, status=400)


async def test_a_run_is_told_without_its_content(start, work, model, activity):
    run = await start()
    await work(run)
    told = await activity(f"/{run}")
    (execution,) = told["executions"]
    assert told["activity"]["id"] == run
    assert (execution["status"], execution["exportStatus"], execution["exportUrl"]) == (
        "SUCCEEDED",
        None,
        None,
    )
    spans = {span["id"]: span for span in execution["spans"]}
    asked = [span for span in spans.values() if span["kind"] == "MODEL"]
    assert [len(span["calls"]) for span in asked] == [1, 1]
    (call,) = asked[0]["calls"]
    assert (call["model"], call["provider"], call["attempt"]) == ("gpt-4.1", "OPENAI", 1)
    assert (call["inputTokens"], call["outputTokens"], call["costUsd"]) == (1000, 500, 0.002)
    assert spans[asked[0]["parentId"]]["name"] == "assess"
    for hidden in ("Elm Street", "About the reading", "You summarise"):
        assert hidden not in json.dumps(told)
    await activity(f"/{uuid4()}", status=404)


async def test_the_key_is_never_told(exporting, activity):
    exporting()
    assert KEY not in json.dumps(await activity("/tracing"))


async def test_nobody_reads_it_without_a_token(client):
    for path in ("", "/tracing", f"/{uuid4()}"):
        assert (await client.get(f"/api/v1/agent-activity{path}")).status_code == 401
