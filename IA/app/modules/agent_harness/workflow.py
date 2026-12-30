"""What the harness has to know about a workflow. The rest is a plain LangGraph graph."""

from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from langgraph.graph import StateGraph
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.model_gateway import ModelGateway
from app.modules.agent_harness.tables import AgentRun
from app.modules.mcp.gateway import DocumentGateway
from app.modules.memory.schemas import NewMemory
from app.modules.tools.contracts import ToolPermission
from app.modules.tools.gateway import ToolGateway


@dataclass(frozen=True, slots=True)
class AgentContext:
    """What a node reaches through `runtime.context`. It is never written."""

    model: ModelGateway
    tools: ToolGateway
    documents: DocumentGateway


@dataclass(frozen=True, slots=True)
class Limits:
    """Of one run. The profile and the AI policy hold too: the lowest limit wins."""

    steps: int
    # Requests sent to a provider, with the retries and the fallback.
    llm_calls: int
    output_tokens: int
    # Each time that it runs: the wait for a person does not count.
    seconds: int


@dataclass(frozen=True, slots=True)
class Workflow:
    """Rules for its graph:

    - The state only holds plain JSON values: it is written after each step.
    - A node reaches the model and the tools through `runtime.context`.
    - The code chooses the tools, their arguments and the documents. An agent may let the model
      say what to read next, among a closed list that its code maps to its tools: the model
      never writes the name of a tool, an identifier or an argument.
    - A node reads what it needs, and the state keeps references, not the results.
    - A node may run twice, after a crash or an answer: one call to a model per node, and
      nothing before `interrupt`.
    - `interrupt` gets `{"kind": ..., ...}`, where the kind is a key of `answers`.
    """

    name: WorkflowName
    # Raise it with any change of the graph or of its state: the runs that wait for a
    # person cannot go on with another version. A change of a skill needs nothing: its
    # fingerprint is in the state.
    version: int
    build: Callable[[], StateGraph[Any, AgentContext, Any, Any]]
    parameters: type[BaseModel]
    # Read in the state, once the graph ended.
    result: type[BaseModel]
    answers: Mapping[str, type[BaseModel]] = field(default_factory=dict[str, type[BaseModel]])
    # By name, with the permissions that they need. None by default.
    tools: frozenset[str] = frozenset()
    permissions: frozenset[ToolPermission] = frozenset()
    # By name, among those that `mcp/catalog.py` approves. None by default.
    documents: frozenset[str] = frozenset()
    # What a run leaves to the next ones, from the values of its last state. It is only kept
    # when the run completes. What a model wrote is a PROPOSAL, unless a person has just
    # answered about it. None by default.
    memories: Callable[[Mapping[str, Any]], Sequence[NewMemory]] | None = None
    # Writes a result of its own, from the values of the last state, in the transaction that
    # completes the run or makes it wait for a person. So it may be called twice for one run.
    record: Callable[[AsyncSession, AgentRun, Mapping[str, Any]], Awaitable[None]] | None = None
    # None: those of the settings.
    limits: Limits | None = None
    # On sample data only.
    demo: bool = False

    def limits_in(self, settings: Settings) -> Limits:
        return self.limits or Limits(
            settings.agent_max_steps,
            settings.agent_max_llm_calls,
            settings.agent_max_output_tokens,
            settings.agent_timeout_seconds,
        )
