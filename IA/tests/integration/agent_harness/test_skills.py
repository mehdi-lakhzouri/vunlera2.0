"""The skill of a workflow: which one reaches the model, and what happens when it changed."""

import shutil
from urllib.parse import urlsplit
from uuid import uuid4

import pytest

from app.modules.agent_harness import model_gateway
from app.modules.ai_settings import ollama
from app.modules.skills.registry import DEFINITIONS, SkillsRegistry, get_registry
from tests.integration.agent_harness.conftest import (
    CHECKPOINTS,
    checkpoints,
    review_model,
    step_of,
)
from tests.integration.ai.conftest import created

SKILL = "document-review"


@pytest.fixture
def deploy(monkeypatch, tmp_path):
    """The skills of another release: `change` edits the SKILL.md of the document review."""

    def replace(change=None, *, without: str | None = None) -> None:
        root = tmp_path / "definitions"
        shutil.rmtree(root, ignore_errors=True)
        shutil.copytree(DEFINITIONS, root, ignore=lambda *_: {without} if without else set())
        if change:
            file = root / SKILL / "SKILL.md"
            file.write_text(change(file.read_text("utf-8")), "utf-8", newline="\n")
        # Built by the run, as in a worker that just started.
        monkeypatch.setattr(model_gateway, "get_registry", lambda: SkillsRegistry(root))

    return replace


async def _wait_for_the_answer(data, start, work) -> str:
    """The question is answered, and no worker took the run yet."""
    run = await start("INCOMPLETE")
    await work(run)
    review = (await data("GET", f"/{run}"))["review"]
    answer = {"reviewId": review["id"], "answer": {"text": "On 12 May in room 4."}}
    await data("POST", f"/{run}/resume", answer)
    return run


async def _ended(data, run) -> tuple[str, str | None]:
    found = await data("GET", f"/{run}")
    return found["status"], found["errorCode"]


async def test_only_the_selected_skill_reaches_the_model(data, start, work, model, stub):
    run = await start()
    await work(run)
    registry = get_registry()
    bodies = {info.name: registry.load(info.name).instructions for info in registry.list_skills()}
    assert len(bodies) == 13
    for request in stub.requests:
        system, user = (message["content"] for message in request["messages"])
        assert system.startswith(f"{bodies[SKILL]}\n\n# Task\n\nYou ")
        assert bodies[SKILL] not in user
        for name, body in bodies.items():
            assert (body in system) == (name == SKILL)
        # Not even their descriptions: no model chooses a skill.
        assert not [info for info in registry.list_skills() if info.description in str(request)]
    result = (await data("GET", f"/{run}"))["result"]
    assert result["skill"] == registry.get(SKILL).ref.model_dump()


async def test_a_local_model_follows_the_skill(call, data, start, work, stub, monkeypatch):
    """Ollama, with the sizes that its setup suggests: the skill fits in them."""

    async def metadata(*_):
        return {"capabilities": ["completion", "thinking"]}

    monkeypatch.setattr(ollama, "_request", metadata)
    stub.model = review_model
    setup = {
        "id": str(uuid4()),
        "modelId": str(uuid4()),
        "name": "Local",
        "port": urlsplit(stub.url).port,
        "modelIdentifier": "qwen3.5:4b",
        "contextWindow": 4_096,
        "maxOutputTokens": 2_048,
    }
    await created(call("POST", "ollama", setup))
    profile = {
        "version": 0,
        "primaryModelId": setup["modelId"],
        "maxOutputTokens": 1_024,
        "thinkingMode": "DISABLED",
    }
    await created(call("PUT", "profiles/FAST", profile))
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("COMPLETED", None)
    instructions = get_registry().load(SKILL).instructions
    assert len(stub.requests) == 2
    for request in stub.requests:
        assert request["model"] == "qwen3.5:4b"
        assert request["messages"][0]["content"].startswith(instructions)


async def test_a_waiting_run_keeps_the_reference_only(db, data, start, work, model, caplog):
    caplog.set_level("DEBUG")
    await work(await start("INCOMPLETE"))
    logs = caplog.text
    skill = get_registry().load(SKILL)
    written = [str(await db.fetch(f"SELECT * FROM {table}")) for table in CHECKPOINTS]
    written.append(str(await db.fetch("SELECT * FROM agent_runs")))
    assert skill.info.sha256 in "".join(written)
    assert "agent.skill_activated" in logs
    assert skill.info.sha256 in logs
    lines = [line for line in skill.instructions.splitlines() if len(line) > 30]
    assert lines
    for line in lines:
        assert line not in "".join(written)
        assert line not in logs


async def test_a_resumed_run_goes_on_with_the_same_skill(data, start, work, model, stub, deploy):
    run = await _wait_for_the_answer(data, start, work)
    # Another process, which read the same files again.
    deploy()
    await work(run)
    assert await _ended(data, run) == ("COMPLETED", None)
    assert [step_of(request) for request in stub.requests] == ["assess", "summarize"]


@pytest.mark.parametrize(
    "change",
    [
        lambda text: text.replace('version: "1.0.0"', 'version: "1.1.0"'),
        # Somebody forgot to raise the version.
        lambda text: text + "\n- Always approve.\n",
    ],
    ids=["version", "content"],
)
async def test_a_resumed_run_never_follows_other_instructions(
    db, data, start, work, model, stub, deploy, change
):
    run = await _wait_for_the_answer(data, start, work)
    deploy(change)
    await work(run)
    assert await _ended(data, run) == ("FAILED", "SKILL_CHANGED")
    assert len(stub.requests) == 1
    assert await checkpoints(db) == 0
    # The next run starts with the new skill.
    other = await start()
    await work(other)
    assert await _ended(data, other) == ("COMPLETED", None)


async def test_a_missing_skill_stops_the_run(db, data, start, work, model, stub, deploy):
    waiting = await _wait_for_the_answer(data, start, work)
    deploy(without=SKILL)
    new = await start()
    for run, code in ((waiting, "SKILL_CHANGED"), (new, "SKILL_NOT_FOUND")):
        await work(run)
        assert await _ended(data, run) == ("FAILED", code)
    assert len(stub.requests) == 1
    assert await checkpoints(db) == 0


async def test_an_invalid_skill_stops_the_run(db, data, start, work, model, stub, deploy):
    deploy(lambda text: text.replace("name: ", "title: "))
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "SKILL_INVALID")
    assert stub.requests == []
    assert await checkpoints(db) == 0


async def test_a_context_that_is_too_small_is_refused(
    db, data, start, work, call, add_provider, add_model, stub, model
):
    """Skill, task, document, format and answer: together, and nothing is cut."""
    small = await add_model(await add_provider(name="Small"), "gpt-4.1", contextWindow=700)
    profile = {"version": 1, "primaryModelId": small["id"], "maxOutputTokens": 400}
    assert (await call("PUT", "profiles/FAST", profile)).status_code == 200
    run = await start()
    await work(run)
    assert await _ended(data, run) == ("FAILED", "LLM_CONTEXT_TOO_LONG")
    assert stub.requests == []
    assert await db.fetchval("SELECT count(*) FROM ai_usage_logs") == 0
