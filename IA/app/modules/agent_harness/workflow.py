"""What the harness has to know about a workflow. The rest is a plain LangGraph graph."""

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

from langgraph.graph import StateGraph
from pydantic import BaseModel

from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.model_gateway import ModelGateway


@dataclass(frozen=True, slots=True)
class Workflow:
    """Rules for its graph:

    - The state only holds plain JSON values: it is written after each step.
    - A node reaches the model through `runtime.context`, which is never written.
    - A node may run twice, after a crash or an answer: one call to a model per node, and
      nothing before `interrupt`.
    - `interrupt` gets `{"kind": ..., ...}`, where the kind is a key of `answers`.
    """

    name: WorkflowName
    # Raise it with any change of the graph or of its state: the runs that wait for a
    # person cannot go on with another version. A change of a skill needs nothing: its
    # fingerprint is in the state.
    version: int
    build: Callable[[], StateGraph[Any, ModelGateway, Any, Any]]
    parameters: type[BaseModel]
    # Read in the state, once the graph ended.
    result: type[BaseModel]
    answers: Mapping[str, type[BaseModel]] = field(default_factory=dict[str, type[BaseModel]])
    # On sample data only.
    demo: bool = False
