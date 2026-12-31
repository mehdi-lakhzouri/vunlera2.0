"""The rules of the harness and of its sample workflow, without any service."""

from typing import Any, cast

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import ValidationError

from app.core.config import ConfigurationError, Environment, load_settings
from app.modules.agent_harness.enums import RunStatus
from app.modules.agent_harness.lifecycle import FINISHED, sources
from app.modules.agent_harness.workflow import AgentContext
from app.modules.agent_harness.workflows import document_review as review
from app.modules.agent_harness.workflows import find_workflow
from app.modules.agent_harness.workflows.document_review import DocumentReviewState
from app.modules.mcp.gateway import DocumentGateway
from app.modules.skills.registry import get_registry
from app.modules.skills.schemas import SkillRef
from app.modules.tools.gateway import ToolGateway

S = RunStatus


def test_a_run_that_ended_never_changes():
    assert {S.COMPLETED, S.FAILED, S.CANCELLED, S.TIMEOUT} == FINISHED
    for status in RunStatus:
        assert not sources(status) & FINISHED


@pytest.mark.parametrize(
    ("status", "allowed"),
    [
        # A person answered.
        (S.QUEUED, {S.WAITING_FOR_REVIEW}),
        (S.RUNNING, {S.QUEUED, S.RUNNING}),
        (S.WAITING_FOR_REVIEW, {S.QUEUED, S.RUNNING}),
        # Only a worker finishes a run.
        (S.COMPLETED, {S.RUNNING}),
        (S.FAILED, {S.QUEUED, S.RUNNING}),
        (S.CANCELLED, {S.QUEUED, S.RUNNING, S.WAITING_FOR_REVIEW}),
        (S.TIMEOUT, {S.RUNNING, S.WAITING_FOR_REVIEW}),
    ],
)
def test_where_each_status_comes_from(status, allowed):
    assert sources(status) == allowed


@pytest.mark.parametrize(
    ("state", "following"),
    [
        ({"missing_information": ["Date"]}, "ask_clarification"),
        ({"missing_information": []}, "summarize"),
    ],
)
def test_the_way_after_the_assessment(state, following):
    assert review.after_assessment(DocumentReviewState(document="X", **state)) == following


@pytest.mark.parametrize(("doubt", "following"), [(True, "ask_review"), (False, "__end__")])
def test_the_way_after_the_summary(doubt, following):
    state = DocumentReviewState(document="X", requires_review=doubt)
    assert review.after_summary(state) == following


def test_the_state_and_the_answers_of_the_model_are_strict():
    for model, values in (
        (DocumentReviewState, {"document": "X", "api_key": "y"}),
        (DocumentReviewState, {"document": "X", "missing_information": "Date"}),
        (review.Assessment, {"missing_information": [], "reasoning": "..."}),
        (review.Summary, {"summary": " ", "missing_information": [], "requires_review": False}),
        (review.Summary, {"summary": "Fine", "missing_information": []}),
    ):
        with pytest.raises(ValidationError):
            model.model_validate(values)


class _Model:
    """Answers in order."""

    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)

    def select_skill(self, name: str) -> SkillRef:
        return get_registry().get(name).ref

    async def ask(self, *_arguments: Any) -> Any:
        return self.answers.pop(0)


async def test_the_graph_asks_twice_when_it_has_to():
    graph = review.build().compile(checkpointer=InMemorySaver())
    config: Any = {"configurable": {"thread_id": "1"}}
    model: Any = _Model(
        review.Assessment(missing_information=["Date"]),
        review.Summary(summary="Fine", missing_information=[], requires_review=True),
    )
    # It uses no tool.
    context = AgentContext(model, cast("ToolGateway", None), cast("DocumentGateway", None))
    kinds: list[str] = []
    entry: Any = {"document": "INCOMPLETE"}
    for answer in ({"text": "Monday"}, {"approved": True}):
        await graph.ainvoke(entry, config, context=context)
        (question,) = (await graph.aget_state(config)).interrupts
        kinds.append(question.value["kind"])
        entry = Command[Any](resume={question.id: answer})
    ended = await graph.ainvoke(entry, config, context=context)
    assert kinds == ["CLARIFICATION", "DECISION"]
    assert (ended["clarification"], ended["summary"], ended["approved"]) == ("Monday", "Fine", True)


def test_the_sample_workflow_does_not_exist_in_production():
    settings = load_settings()
    assert find_workflow("DOCUMENT_REVIEW", settings) is review.DOCUMENT_REVIEW
    assert find_workflow("ANOTHER", settings) is None
    production = settings.model_copy(update={"app_env": Environment.PRODUCTION})
    assert find_workflow("DOCUMENT_REVIEW", production) is None


@pytest.mark.parametrize(
    "name",
    ["agent_max_steps", "agent_max_llm_calls", "agent_timeout_seconds", "agent_max_output_tokens"],
)
def test_no_limit_can_be_removed(name):
    with pytest.raises(ConfigurationError, match=name.upper()):
        load_settings(**{name: 0})
