"""An agent that quotes the knowledge. It only exists here: no workflow of the product does yet."""

import asyncio
import json
from uuid import uuid4

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from pydantic import BaseModel, ConfigDict

from app.ai.enums import ProfileName
from app.core.responses import ApiModel
from app.modules.agent_harness import router, workflows
from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.workflow import AgentContext, Workflow
from app.modules.context.contracts import Context
from app.modules.knowledge.retrieval import as_blocks
from app.modules.tools.catalog import KNOWLEDGE_SEARCH
from app.modules.tools.contracts import ToolPermission
from app.workers import tasks
from tests.integration.ai.conftest import created
from tests.support.tokens import bearer, service_token


class _Parameters(ApiModel):
    question: str


class _State(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = ""
    advice: str = ""


class _Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    advice: str


async def advise(state: _State, runtime: Runtime[AgentContext]) -> dict[str, object]:
    found = await runtime.context.tools.call(KNOWLEDGE_SEARCH, {"query": state.question})
    answer = await runtime.context.model.ask(
        ProfileName.FAST, Context("Advise in one sentence.", as_blocks(found)), _Answer
    )
    return {"advice": answer.advice}


def _build() -> StateGraph[_State, AgentContext, _State, _State]:
    graph = StateGraph(_State, context_schema=AgentContext)
    graph.add_node("advise", advise)
    graph.add_edge(START, "advise")
    graph.add_edge("advise", END)
    return graph


ADVISER = Workflow(
    name=WorkflowName.DOCUMENT_REVIEW,
    version=8,
    build=_build,
    parameters=_Parameters,
    result=_Answer,
    answers={},
    tools=frozenset({"knowledge.search"}),
    permissions=frozenset({ToolPermission.KNOWLEDGE_READ}),
    demo=True,
)


async def test_an_agent_reads_the_passages_as_data(
    known, client, place, stub, add_provider, add_model, call, db, monkeypatch
):
    monkeypatch.setattr(workflows, "_WORKFLOWS", {"DOCUMENT_REVIEW": ADVISER})
    monkeypatch.setattr(router, "_enqueue", lambda _run_id: None)
    model = await add_model(await add_provider(), "gpt-4.1")
    profile = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 4_000}
    await created(call("PUT", "profiles/FAST", profile | {"maxRetries": 0}))
    stub.model = lambda _request: {"content": json.dumps({"advice": "Prepare the queries."})}

    actor = str(uuid4())

    def headers() -> dict[str, str]:
        return bearer(service_token(actorId=actor, projectId=place["projectId"]))

    run = {
        "id": str(uuid4()),
        "workflow": "DOCUMENT_REVIEW",
        "parameters": {"question": "prepared statements in the database"},
    }
    assert (await client.post("/api/v1/agent-runs", json=run, headers=headers())).status_code == 202
    await asyncio.to_thread(tasks.run_agent.run, run["id"])

    ended = (await client.get(f"/api/v1/agent-runs/{run['id']}", headers=headers())).json()["data"]
    assert ended["status"] == "COMPLETED"
    assert ended["result"] == {"advice": "Prepare the queries."}
    system, user = (message["content"] for message in stub.requests[-1]["messages"])
    assert "prepareStatement" not in system
    lines = user.split("\n")
    quoted = [json.loads(lines[n + 1]) for n, line in enumerate(lines) if "<document" in line]
    assert quoted[0]["title"] == "SQL Injection Prevention Cheat Sheet"
    assert quoted[0]["url"].startswith("https://cheatsheetseries.owasp.org/")
    # The search is counted for who asked, like the answer.
    usage = await db.fetch(
        "SELECT DISTINCT p.name::text FROM ai_usage_logs JOIN ai_model_profiles p"
        " ON p.id = profile_id WHERE project_id = $1 AND user_id = $2",
        *(place["projectId"], actor),
    )
    assert {row["name"] for row in usage} == {"EMBEDDING", "FAST"}
    # The trace knows which public passages were found, and which search paid for them.
    found = await db.fetchrow(
        "SELECT s.details, p.name::text FROM agent_spans s JOIN ai_usage_logs u"
        " ON u.agent_span_id = s.id JOIN ai_model_profiles p ON p.id = u.profile_id"
        " WHERE s.name = 'knowledge.search'"
    )
    assert found["name"] == "EMBEDDING"
    assert quoted[0]["url"] in json.loads(found["details"])["sources"]
    assert "prepared statements" not in found["details"]
