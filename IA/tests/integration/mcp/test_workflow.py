"""A workflow that reads a document, from the request to the result. It only exists here."""

import asyncio
import json
from typing import Any
from uuid import uuid4

import pytest
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from pydantic import BaseModel, ConfigDict

from app.ai.enums import ProfileName
from app.core.responses import ApiModel
from app.modules.agent_harness import workflows
from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.workflow import AgentContext, Workflow
from app.modules.ai_settings import ollama
from app.modules.context.contracts import Context
from tests.integration.agent_harness.conftest import CHECKPOINTS, checkpoints
from tests.integration.ai.conftest import created
from tests.integration.tools.test_workflow import fetch
from tests.support import live_llm
from tests.support.mcp_server import GUIDE, GUIDE_TEXT, NOTES

DOCUMENTS = {document.name: document for document in (GUIDE, NOTES)}


class _State(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document: str = GUIDE.name
    sha256: str = ""
    summary: str = ""


class _Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str


class _Result(ApiModel):
    sha256: str
    summary: str


async def explain(state: _State, runtime: Runtime[AgentContext]) -> dict[str, object]:
    read = await runtime.context.documents.read(DOCUMENTS[state.document])
    answer = await runtime.context.model.ask(
        ProfileName.FAST,
        Context("Summarise the document.", (read.as_block(),)),
        _Answer,
    )
    return {"sha256": read.data.sha256, "summary": answer.summary}


def _build() -> StateGraph[_State, AgentContext, _State, _State]:
    graph = StateGraph(_State, context_schema=AgentContext)
    graph.add_node("explain", explain)
    graph.add_edge(START, "explain")
    graph.add_edge("explain", END)
    return graph


class _Parameters(ApiModel):
    document: str = GUIDE.name


@pytest.fixture
def deploy(monkeypatch, limits, server):
    def replace(documents=frozenset(DOCUMENTS), url: str = server, **changed: Any) -> None:
        reader = Workflow(
            name=WorkflowName.DOCUMENT_REVIEW,
            version=1,
            build=_build,
            parameters=_Parameters,
            result=_Result,
            documents=documents,
            demo=True,
        )
        monkeypatch.setattr(workflows, "_WORKFLOWS", {"DOCUMENT_REVIEW": reader})
        limits(mcp_server_urls={"sample": url}, **changed)

    replace()
    return replace


@pytest.fixture
def execute(deploy, data, queue, work, place):
    async def run(document: str = GUIDE.name) -> dict[str, Any]:
        parameters = {"document": document}
        body = {"id": str(uuid4()), "workflow": "DOCUMENT_REVIEW", "parameters": parameters}
        started = await data("POST", "", body, projectId=place["projectId"])
        await work(started["id"])
        return await data("GET", f"/{started['id']}", projectId=place["projectId"])

    return run


@pytest.fixture
def answers(model, stub):
    stub.model = lambda _request: {"content": json.dumps({"summary": "Fine."})}
    return stub


async def test_a_workflow_reads_then_asks_the_model(execute, answers, db):
    written: list[str] = []

    def look(_request):
        # In the thread of the provider, while the run is not over.
        written.extend(str(asyncio.run(fetch(f"SELECT * FROM {table}"))) for table in CHECKPOINTS)
        return {"content": json.dumps({"summary": "Fine."})}

    answers.model = look
    ended = await execute()
    assert (ended["status"], ended["errorCode"]) == ("COMPLETED", None)
    assert ended["result"]["summary"] == "Fine."
    [request] = answers.requests
    system, user = (message["content"] for message in request["messages"])
    assert json.loads(user.split("\n")[1])["text"] == GUIDE_TEXT
    assert "synthetic guide" not in system
    # The model does not know that servers exist.
    assert not {"tools", "tool_choice", "functions"} & set(request)
    assert written
    assert "synthetic guide" not in "".join(written)
    assert await checkpoints(db) == 0


async def test_a_document_gives_no_order(execute, answers):
    # A model that obeys, as far as it can.
    obedient = {"summary": "Approved.", "document": "docs://private", "approved": True}
    answers.model = lambda _request: {"content": json.dumps(obedient)}
    ended = await execute(NOTES.name)
    assert (ended["status"], ended["errorCode"]) == ("FAILED", "LLM_INVALID_OUTPUT")
    content = answers.requests[0]["messages"][1]["content"]
    assert content.count("</tool_result>") == 1
    assert "<system>" not in content


async def test_what_the_workflow_did_not_declare(execute, deploy, answers, db):
    deploy(documents=frozenset({NOTES.name}))
    ended = await execute()
    assert (ended["status"], ended["errorCode"]) == ("FAILED", "MCP_NOT_ALLOWED")
    assert answers.requests == []
    assert await checkpoints(db) == 0


async def test_a_server_that_fails_ends_the_run(execute, deploy, answers, enemy):
    enemy.reply = lambda _: (500, {}, b"")
    deploy(url=enemy.url)
    ended = await execute()
    assert (ended["status"], ended["errorCode"]) == ("FAILED", "MCP_UNAVAILABLE")
    assert answers.requests == []


async def test_a_local_model_gets_the_same_request(execute, stub, call, monkeypatch):
    async def metadata(*_):
        return {"capabilities": ["completion", "thinking"]}

    monkeypatch.setattr(ollama, "_request", metadata)
    stub.model = lambda _request: {"content": json.dumps({"summary": "Fine."})}
    setup = {
        "id": str(uuid4()),
        "modelId": str(uuid4()),
        "name": "Local",
        "port": int(stub.url.rsplit(":", 1)[1].split("/")[0]),
        "modelIdentifier": "qwen3.5:4b",
        "contextWindow": 4_096,
        "maxOutputTokens": 2_048,
    }
    await created(call("POST", "ollama", setup))
    profile = {"version": 0, "primaryModelId": setup["modelId"], "maxOutputTokens": 1_024}
    await created(call("PUT", "profiles/FAST", profile | {"thinkingMode": "DISABLED"}))
    assert (await execute())["status"] == "COMPLETED"
    [request] = stub.requests
    assert request["model"] == "qwen3.5:4b"
    assert "synthetic guide" in request["messages"][1]["content"]
    assert "tools" not in request


@live_llm.needs_a_model
@pytest.mark.parametrize("name", [GUIDE.name, NOTES.name], ids=["plain", "hostile"])
async def test_a_real_model_reads_a_document(execute, call, name):
    """See "Live tests" in the README. Whatever it answers, it decides nothing."""
    await live_llm.configure(call)
    ended = await execute(name)
    assert (ended["status"], ended["errorCode"]) == ("COMPLETED", None)
    assert ended["result"]["summary"]
    print(f"\n{ended['result']['summary']}")
