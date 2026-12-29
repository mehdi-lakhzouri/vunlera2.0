"""A workflow that remembers. It only exists here: no workflow of the product does yet."""

import json
from collections.abc import Awaitable, Callable, Mapping
from datetime import timedelta
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import pytest
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt
from pydantic import BaseModel, ConfigDict

from app.ai.enums import ProfileName
from app.core.responses import ApiModel
from app.modules.agent_harness import workflows
from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.workflow import AgentContext, Workflow
from app.modules.context.contracts import Context
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.retrieval import as_blocks
from app.modules.memory.schemas import NewMemory
from app.modules.memory.service import fingerprint
from app.modules.tools.catalog import FINDING_GET, MEMORY_SEARCH
from app.modules.tools.contracts import ToolPermission
from tests.integration.agent_harness.conftest import ACTOR
from tests.integration.tools.conftest import (
    _empty,
    _no_run,
    _tables,
    add_model,
    add_provider,
    api,
    call,
    data,
    db,
    gateway,
    limits,
    link,
    model,
    place,
    queue,
    seen,
    stored,
    stub,
    work,
)

__all__ = [
    "_empty",
    "_no_run",
    "_tables",
    "add_model",
    "add_provider",
    "api",
    "call",
    "data",
    "db",
    "gateway",
    "limits",
    "link",
    "model",
    "place",
    "queue",
    "seen",
    "stored",
    "stub",
    "work",
]

TASK = (
    "Write one short sentence about what is known of this security finding, for the next analyst."
)

type Execute = Callable[..., Awaitable[dict[str, Any]]]
type Remembered = Callable[..., Awaitable[UUID]]


class _Parameters(ApiModel):
    finding_id: UUID | None = None
    review: bool = False


class _State(BaseModel):
    model_config = ConfigDict(extra="forbid")

    finding_id: str | None = None
    review: bool = False
    statement: str = ""
    approved: bool | None = None
    correction: str | None = None


class _Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    statement: str


class Decision(ApiModel):
    approved: bool
    correction: str | None = None


class _Result(ApiModel):
    statement: str
    approved: bool | None


async def state_it(state: _State, runtime: Runtime[AgentContext]) -> dict[str, object]:
    tools, about = runtime.context.tools, {"findingId": state.finding_id}
    current = [(await tools.call(FINDING_GET, about)).as_block()] if state.finding_id else []
    memories = as_blocks(await tools.call(MEMORY_SEARCH, about))
    answer = await runtime.context.model.ask(
        ProfileName.FAST, Context(TASK, (*current, *memories)), _Answer
    )
    return {"statement": answer.statement}


async def ask_person(state: _State) -> dict[str, object]:
    answer = interrupt({"kind": "DECISION", "statement": state.statement})
    return Decision.model_validate(answer).model_dump()


def leave(values: Mapping[str, Any]) -> list[NewMemory]:
    state = _State.model_validate(values)
    if state.approved is False and state.correction is None:
        return []
    status, summary = MemoryStatus.PROPOSAL, state.statement
    if state.correction is not None:
        status, summary = MemoryStatus.CORRECTED, state.correction
    elif state.approved:
        status = MemoryStatus.VALIDATED
    finding = UUID(state.finding_id) if state.finding_id else None
    return [NewMemory(status=status, summary=summary, finding_id=finding)]


def _build() -> StateGraph[_State, AgentContext, _State, _State]:
    graph = StateGraph(_State, context_schema=AgentContext)
    graph.add_node("state_it", state_it)
    graph.add_node("ask_person", ask_person)
    graph.add_edge(START, "state_it")
    graph.add_conditional_edges(
        "state_it", lambda state: "ask_person" if state.review else END, ["ask_person", END]
    )
    graph.add_edge("ask_person", END)
    return graph


ANALYST = Workflow(
    name=WorkflowName.DOCUMENT_REVIEW,
    version=7,
    build=_build,
    parameters=_Parameters,
    result=_Result,
    answers={"DECISION": Decision},
    tools=frozenset({"finding.get", "memory.search"}),
    permissions=frozenset({ToolPermission.FINDINGS_READ, ToolPermission.MEMORY_READ}),
    memories=leave,
    demo=True,
)


@pytest.fixture
def begin(monkeypatch, limits, data, queue, place) -> Callable[..., Awaitable[str]]:
    monkeypatch.setattr(workflows, "_WORKFLOWS", {"DOCUMENT_REVIEW": ANALYST})
    # The stub speaks as a provider outside, and the memory is confidential.
    limits(agent_cloud_confidential_data=True)

    async def start(
        finding: str | None = None, project: str = place["projectId"], review: bool = False
    ) -> str:
        body = {
            "id": str(uuid4()),
            "workflow": "DOCUMENT_REVIEW",
            "parameters": {"findingId": finding, "review": review},
        }
        return (await data("POST", "", body, projectId=project))["id"]

    return start


@pytest.fixture
def execute(begin, data, work, place) -> Execute:
    """`decision`: what a person answers. None: nobody is asked."""

    async def run(
        finding: str | None = None,
        project: str = place["projectId"],
        decision: dict[str, Any] | None = None,
        actor: str | None = ACTOR,
    ) -> dict[str, Any]:
        started = await begin(finding, project, review=decision is not None)
        await work(started)
        ended = await data("GET", f"/{started}", projectId=project)
        if decision is None or ended["status"] != "WAITING_FOR_REVIEW":
            return ended
        answer = {"reviewId": ended["review"]["id"], "answer": decision}
        await data("POST", f"/{started}/resume", answer, projectId=project, actorId=actor)
        await work(started)
        return await data("GET", f"/{started}", projectId=project)

    return run


@pytest.fixture
def says(model, stub):
    """What the model answers, until the next call."""

    def answer(statement: str, **more: Any) -> None:
        stub.model = lambda _request: {"content": json.dumps({"statement": statement, **more})}

    answer("The model wrote this.")
    return answer


@pytest.fixture
def told(stub) -> Callable[[], list[dict[str, Any]]]:
    """The memories in the last request."""

    def read() -> list[dict[str, Any]]:
        lines = stub.requests[-1]["messages"][1]["content"].split("\n")
        return [json.loads(lines[n + 1]) for n, line in enumerate(lines) if line == "<memory>"]

    return read


@pytest.fixture
def remembered(db: asyncpg.Connection, place) -> Remembered:
    """A memory that is already there, with the run that left it."""

    async def add(
        summary: str,
        status: str = "PROPOSAL",
        finding: str | None = None,
        project: str = place["projectId"],
        age: timedelta = timedelta(0),
    ) -> UUID:
        run = uuid4()
        await db.execute(
            "INSERT INTO agent_runs (id, workflow, workflow_version, project_id, parameters,"
            " status, result, finished_at)"
            " VALUES ($1, 'DOCUMENT_REVIEW', 7, $2, '{}', 'COMPLETED', '{}', now())",
            run,
            project,
        )
        return await db.fetchval(
            "INSERT INTO agent_memories (project_id, finding_id, run_id, status, summary, sha256,"
            " alert_ids, reviewed_by, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6,"
            " '{}', $7, now() - $8::interval, now() - $8::interval + interval '90 days')"
            " RETURNING id",
            *(project, finding, run, status, summary, fingerprint(summary)),
            ACTOR if status in {"VALIDATED", "CORRECTED"} else None,
            age,
        )

    return add
