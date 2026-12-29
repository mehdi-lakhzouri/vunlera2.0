"""What the harness has to know about a workflow. The rest is a plain LangGraph graph."""

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from langgraph.graph import StateGraph
from pydantic import BaseModel

from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.model_gateway import ModelGateway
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
class Workflow:
    """Rules for its graph:

    - The state only holds plain JSON values: it is written after each step.
    - A node reaches the model and the tools through `runtime.context`.
    - The code chooses the tools, their arguments and the documents, never an answer of the
      model. A node reads what it needs, and the state keeps references, not the results.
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
    # On sample data only.
    demo: bool = False
