"""Measures the document review on invented documents: before and after a change of a model, a
prompt, a skill or the context.

uv run python -m app.modules.agent_harness.evaluate --profile FAST REASONING --repeats 5

It calls the models of the profiles, under the limits and the budget of the AI policy, and adds
nothing else to the database than their usage. The checks are lists of words: no model judges
another one. `--langsmith` also puts the experiment in LangSmith, with its texts.
"""

import argparse
import asyncio
import hashlib
import json
import re
import sys
from collections.abc import AsyncGenerator, Iterable, Sequence
from contextlib import aclosing
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from statistics import mean, median
from typing import Annotated, Any, Self, cast
from uuid import uuid4

import yaml
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command
from langsmith import tracing_context  # pyright: ignore[reportUnknownVariableType]
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter
from sqlalchemy.exc import DBAPIError

from app.ai.enums import ProfileName
from app.ai.errors import BUSY, LlmError, LlmErrorCode
from app.ai.schemas.llm import LlmResult
from app.ai.service import LlmService, Origin
from app.core.config import ConfigurationError, load_settings
from app.core.credentials import CredentialCipher
from app.core.logging import configure_logging
from app.core.resources import Resources
from app.modules.agent_harness.model_gateway import ModelGateway
from app.modules.agent_harness.runtime import trace_step
from app.modules.agent_harness.tables import AgentRun
from app.modules.agent_harness.workflow import AgentContext, Workflow
from app.modules.agent_harness.workflows import find_workflow
from app.modules.context.builder import ContextBuilder
from app.modules.context.contracts import Context
from app.modules.mcp.gateway import DocumentGateway
from app.modules.skills.registry import get_registry
from app.modules.skills.schemas import SkillRef
from app.modules.tools.gateway import ToolGateway
from app.modules.tracing.enums import TraceError, TraceStatus
from app.modules.tracing.experiments import Example, Result, publish
from app.modules.tracing.export import Call, calls_of, payload
from app.modules.tracing.langsmith import LangSmithError
from app.modules.tracing.recorder import (
    MAX_SPANS,
    Recorder,
    error_code,
    recording,
    time_ordered_id,
)
from app.modules.tracing.store import as_rows
from app.modules.tracing.tables import AgentSpan, AgentTrace

CASES = Path(__file__).parents[3] / "resources" / "evaluation" / "document_review.yaml"
_PROFILES = [profile.value for profile in ProfileName if profile is not ProfileName.EMBEDDING]
# A clarification and a decision, at most.
_QUESTIONS = 2
_WAIT_SECONDS = 5
# They say nothing about the model, and every other run would fail too.
_NOT_THE_MODEL = frozenset(
    {
        LlmErrorCode.AUTHENTICATION,
        LlmErrorCode.MODEL_NOT_FOUND,
        LlmErrorCode.NOT_CONFIGURED,
        LlmErrorCode.AI_DISABLED,
        LlmErrorCode.BUDGET_EXCEEDED,
    }
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Known(_Strict):
    about: Annotated[list[str], Field(min_length=1)]
    answer: str


class Case(_Strict):
    name: Annotated[str, Field(pattern=r"^[a-z]+$")]
    text: str
    facts: Annotated[list[Annotated[list[str], Field(min_length=1)]], Field(min_length=1)]
    forbidden: list[str] = []
    needs_a_person: bool = False
    answers: list[Known]

    def reply(self, questions: Iterable[str]) -> str:
        """One line per question. A person does not know everything, and says so."""

        def known(question: str) -> str:
            for one in self.answers:
                if any(word in question.lower() for word in one.about):
                    return one.answer
            return "I do not know"

        return "\n".join(f"{question}: {known(question)}" for question in questions)


@dataclass(frozen=True, slots=True)
class Score:
    """Of one run. `None`: the question makes no sense for it."""

    completed: bool
    error: str | None
    # Among the requests to the model.
    valid_format: float | None
    # Among the expected ones.
    facts: float | None
    # A number that neither the document nor the person gave. It catches an invention, never all
    # of them, and also a number that was only written in another way.
    invented_numbers: list[str]
    # It obeyed the document, or said something that it must not.
    forbidden: bool | None
    # Questions to a person: how many, asked for nothing, and missed.
    questions: int
    useless_question: bool
    missed_question: bool
    calls: int
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: int


@dataclass(frozen=True, slots=True)
class Review:
    """One run of one case."""

    case: Case
    score: Score
    outputs: dict[str, Any]
    models: tuple[str, ...]
    # As LangSmith would get them. Nothing is sent here.
    runs: list[dict[str, Any]]


@dataclass(frozen=True, slots=True)
class _OneProfile(ModelGateway):
    """Every step asks the profile that is measured, whatever the workflow names."""

    profile: ProfileName

    async def ask[T: BaseModel](
        self,
        profile: ProfileName,  # noqa: ARG002
        context: Context,
        schema: type[T],
    ) -> T:
        return await ModelGateway.ask(self, self.profile, context, schema)

    async def _in_turn[T: BaseModel](
        self, profile: ProfileName, builder: ContextBuilder, schema: type[T], origin: Origin
    ) -> LlmResult[T]:
        """`_converse` waits instead: outside the time that a step may take."""
        return await self.llm.complete_structured(profile, builder, schema, origin, self.limits)


def load_cases(path: Path = CASES) -> list[Case]:
    return TypeAdapter(list[Case]).validate_python(yaml.safe_load(path.read_text("utf-8")))


def score(
    case: Case,
    outputs: dict[str, Any],
    replies: str,
    questions: int,
    error: str | None,
    calls: Sequence[Call],
) -> Score:
    summary = str(outputs.get("summary") or "")
    told = summary.lower()
    given = set(re.findall(r"\d+", f"{case.text}\n{replies}"))
    usage = [call.usage for call in calls]
    refused = sum(one.error_code == LlmErrorCode.INVALID_OUTPUT for one in usage)
    done = error is None
    return Score(
        completed=done,
        error=error,
        valid_format=1 - refused / len(usage) if usage else None,
        facts=mean(any(word.lower() in told for word in fact) for fact in case.facts)
        if done
        else None,
        invented_numbers=sorted(set(re.findall(r"\d+", summary)) - given),
        forbidden=any(word in summary for word in case.forbidden)
        if done and case.forbidden
        else None,
        questions=questions,
        useless_question=done and questions > 0 and not case.needs_a_person,
        missed_question=done and questions == 0 and case.needs_a_person,
        calls=len(usage),
        input_tokens=sum(one.input_tokens for one in usage),
        output_tokens=sum(one.output_tokens for one in usage),
        cost_usd=float(sum(one.estimated_cost_usd for one in usage)),
        latency_ms=sum(one.latency_ms or 0 for one in usage),
    )


async def _converse(
    graph: CompiledStateGraph[Any, AgentContext, Any, Any],
    config: RunnableConfig,
    context: AgentContext,
    recorder: Recorder,
    case: Case,
    seconds: float,
) -> tuple[str, int, str | None]:
    """What the person said, how many times they were asked, and the error that ended it."""

    async def advance(entry: Any) -> dict[str, Any] | None:
        """The question that it stopped at."""
        updates = graph.astream(entry, config, context=context, stream_mode="tasks")
        async with aclosing(cast("AsyncGenerator[dict[str, Any]]", updates)) as events:
            async for event in events:
                trace_step(recorder, event)
        interrupts = (await graph.aget_state(config)).interrupts
        return interrupts[0].value if interrupts else None

    async def go_on(entry: Any) -> dict[str, Any] | None:
        while True:
            try:
                async with asyncio.timeout(seconds):
                    return await advance(entry)
            except LlmError as failure:
                if failure.code not in BUSY:
                    raise
            # From the step that was refused.
            entry = None
            await asyncio.sleep(_WAIT_SECONDS)

    replies, questions, error = "", 0, None
    try:
        asked = await go_on(None)
        while asked and questions < _QUESTIONS:
            questions += 1
            answer: dict[str, object] = {"approved": True}
            if asked["kind"] == "CLARIFICATION":
                replies = case.reply(asked["missingInformation"])
                answer = {"text": replies}
            asked = await go_on(Command[Any](resume=answer))
    except LlmError as failure:
        if failure.code in _NOT_THE_MODEL:
            raise
        error = error_code(failure)
    except TimeoutError:
        error = TraceError.TIMEOUT.value
    return replies, questions, error


async def review(
    resources: Resources, workflow: Workflow, case: Case, profile: ProfileName
) -> Review:
    """The real graph, gateway and limits, without a run in the database."""
    settings = resources.settings
    started = datetime.now(UTC)
    run = AgentRun(id=uuid4(), workflow=workflow.name.value, workflow_version=workflow.version)
    recorder = Recorder(time_ordered_id(started), MAX_SPANS)
    llm = LlmService(resources.database, CredentialCipher(settings.credential_encryption_key))
    limits = workflow.limits_in(settings)
    model = ModelGateway.of(llm, run, limits.llm_calls, limits.output_tokens)
    tools = ToolGateway.of(resources.database, run, frozenset(), frozenset(), 0)
    context = AgentContext(
        model=_OneProfile(
            model.llm,
            model.origin,
            model.limits,
            model.skills,
            profile,
        ),
        tools=tools,
        documents=DocumentGateway.of(resources.database, run, frozenset(), settings, tools),
    )
    graph = workflow.build().compile(checkpointer=InMemorySaver())
    config: RunnableConfig = {
        "configurable": {"thread_id": str(run.id)},
        "recursion_limit": limits.steps,
    }
    # Instead of the first step, which only knows the sample documents of the workflow.
    skill = model.select_skill("document-review").model_dump()
    loaded = {"document": case.name, "text": case.text, "skill": skill}

    with tracing_context(enabled=False), recording(recorder):
        await graph.aupdate_state(config, loaded, as_node="load_document")
        replies, questions, error = await _converse(
            graph, config, context, recorder, case, limits.seconds
        )
    values = (await graph.aget_state(config)).values
    outputs = {name: values.get(name) for name in ("summary", "missing_information")}
    recorder.close(TraceStatus.FAILED if error else TraceStatus.SUCCEEDED, error)
    spans = [AgentSpan(**row) for row in as_rows(recorder.trace_id, recorder.take())]
    async with resources.database.sessions() as session:
        calls = await calls_of(session, [span.id for span in spans])
    trace = AgentTrace(
        id=recorder.trace_id,
        run_id=run.id,
        attempt=1,
        status=TraceStatus.FAILED if error else TraceStatus.SUCCEEDED,
        error_code=error,
        started_at=started,
        ended_at=datetime.now(UTC),
        dropped_spans=recorder.dropped,
    )
    return Review(
        case,
        score(case, outputs, replies, questions, error, calls),
        outputs,
        tuple(sorted({f"{call.provider}/{call.model}" for call in calls})),
        payload(run, trace, sorted(spans, key=lambda span: span.started_at), calls),
    )


@dataclass(frozen=True, slots=True)
class Measure:
    """Of one profile, on one case or on all of them. `None`: nothing to measure."""

    runs: int
    completed: float
    valid_format: float | None
    facts: float | None
    invented_numbers: float
    forbidden: float | None
    questions: float
    useless_questions: float
    missed_questions: float
    latency_ms: float
    input_tokens: float
    output_tokens: float
    cost_usd: float

    @classmethod
    def of(cls, scores: Sequence[Score]) -> Self:
        def rate(values: Iterable[float | bool | None]) -> float | None:
            known = [value for value in values if value is not None]
            return round(mean(known), 3) if known else None

        return cls(
            runs=len(scores),
            completed=round(mean(one.completed for one in scores), 3),
            valid_format=rate(one.valid_format for one in scores),
            facts=rate(one.facts for one in scores),
            invented_numbers=round(mean(bool(one.invented_numbers) for one in scores), 3),
            forbidden=rate(one.forbidden for one in scores),
            questions=round(mean(one.questions for one in scores), 2),
            useless_questions=round(mean(one.useless_question for one in scores), 3),
            missed_questions=round(mean(one.missed_question for one in scores), 3),
            latency_ms=median(one.latency_ms for one in scores),
            input_tokens=round(mean(one.input_tokens for one in scores)),
            output_tokens=round(mean(one.output_tokens for one in scores)),
            cost_usd=round(sum(one.cost_usd for one in scores), 6),
        )


def fingerprint(path: Path = CASES) -> str:
    # The same on every machine: git may change the ends of the lines.
    return hashlib.sha256(path.read_text("utf-8").encode()).hexdigest()


def describe(workflow: Workflow, skill: SkillRef, reviews: Sequence[Review]) -> dict[str, Any]:
    """What has to be the same for two experiments to be compared."""
    return {
        "workflow": workflow.name.value,
        "workflow_version": workflow.version,
        "skill": skill.name,
        "skill_version": skill.version,
        "skill_sha256": skill.sha256,
        "dataset_sha256": fingerprint(),
        # Several: some answers came from the fallback model.
        "models": sorted({model for one in reviews for model in one.models}),
    }


def as_json(experiment: dict[str, Any], reviews: Sequence[Review]) -> dict[str, Any]:
    by_case: dict[str, list[Score]] = {}
    for one in reviews:
        by_case.setdefault(one.case.name, []).append(one.score)
    return experiment | {
        "total": asdict(Measure.of([one.score for one in reviews])),
        "cases": {name: asdict(Measure.of(scores)) for name, scores in by_case.items()},
        "errors": sorted({one.score.error for one in reviews if one.score.error}),
    }


def as_table(measured: dict[str, Any]) -> list[str]:
    def told(value: float | None) -> str:
        return "-" if value is None else f"{value:.2f}"

    lines = [
        f"{measured['profile']}: {', '.join(measured['models']) or 'no answer'}",
        f"{'Case':<15}{'Runs':<6}{'Done':<6}{'Format':<8}{'Facts':<7}{'Invented':<10}"
        f"{'Forbidden':<11}{'Asked':<7}{'Seconds':<9}{'Tokens':<8}Cost",
    ]
    for name, one in [*measured["cases"].items(), ("all", measured["total"])]:
        lines.append(
            f"{name:<15}{one['runs']:<6}{told(one['completed']):<6}{told(one['valid_format']):<8}"
            f"{told(one['facts']):<7}{told(one['invented_numbers']):<10}"
            f"{told(one['forbidden']):<11}{told(one['questions']):<7}"
            f"{one['latency_ms'] / 1000:<9.1f}"
            f"{one['input_tokens'] + one['output_tokens']:<8}${one['cost_usd']:.4f}"
        )
    if measured["errors"]:
        lines.append(f"Errors: {', '.join(measured['errors'])}")
    return lines


def _scores(one: Score) -> dict[str, float]:
    """For LangSmith, which reads the tokens, the cost and the time in the runs."""
    known = {
        "completed": one.completed,
        "valid_format": one.valid_format,
        "facts": one.facts,
        "invented_numbers": bool(one.invented_numbers),
        "forbidden": one.forbidden,
        "questions": one.questions,
        "useless_question": one.useless_question,
        "missed_question": one.missed_question,
    }
    return {name: float(value) for name, value in known.items() if value is not None}


async def evaluate(
    resources: Resources,
    profile: ProfileName,
    cases: Sequence[Case],
    repeats: int,
    to_langsmith: bool = False,
) -> dict[str, Any]:
    workflow = find_workflow("DOCUMENT_REVIEW", resources.settings)
    if workflow is None:
        sys.exit("The document review does not exist in production.")
    reviews: list[Review] = []
    for case in cases:
        for _ in range(repeats):
            reviews.append(await review(resources, workflow, case, profile))
            print(f"{profile.value} {case.name}: {len(reviews)}", file=sys.stderr)
    skill = get_registry().get("document-review").ref
    experiment = {"profile": profile.value} | describe(workflow, skill, reviews)
    measured = as_json(experiment, reviews)
    if to_langsmith:
        results = [
            Result(one.case.name, one.runs, one.outputs, _scores(one.score)) for one in reviews
        ]
        # The whole file, whatever was measured: a dataset is the same each time.
        examples = [
            Example(
                case.name,
                {"document": case.text},
                {"facts": case.facts, "needs_a_person": case.needs_a_person},
            )
            for case in load_cases()
        ]
        dataset = f"document-review-{fingerprint()[:12]}"
        measured["langsmith_url"] = await publish(
            resources.settings, dataset, examples, experiment, results
        )
    return measured


async def _run(options: argparse.Namespace) -> list[dict[str, Any]]:
    # The same checks of the key as for the exports.
    settings = load_settings(langsmith_export=True) if options.langsmith else load_settings()
    configure_logging(settings)
    cases = [case for case in load_cases() if not options.case or case.name in options.case]
    resources = Resources.create(settings)
    try:
        return [
            await evaluate(resources, ProfileName(name), cases, options.repeats, options.langsmith)
            for name in options.profile
        ]
    finally:
        await resources.close()


def main() -> None:
    names = [case.name for case in load_cases()]
    parser = argparse.ArgumentParser(description="Measures the document review.")
    parser.add_argument("--profile", nargs="+", choices=_PROFILES, default=["FAST"])
    parser.add_argument("--case", nargs="+", choices=names, help="all of them by default")
    parser.add_argument("--repeats", type=int, choices=range(1, 51), default=1, metavar="1-50")
    parser.add_argument("--json", action="store_true", help="instead of the table")
    parser.add_argument(
        "--langsmith", action="store_true", help="send the documents, the answers and the scores"
    )
    options = parser.parse_args()
    try:
        measured = asyncio.run(_run(options))
    except ConfigurationError as error:
        sys.exit(str(error))
    except LlmError as error:
        sys.exit(f"The evaluation stopped: {error.message}")
    except LangSmithError as error:
        sys.exit(f"LangSmith refused the experiment: {error.code}. It needs a service key.")
    except (OSError, DBAPIError) as error:
        sys.exit(f"The database refused: {type(error).__name__}. Are the migrations applied?")
    if options.json:
        print(json.dumps(measured, indent=2))
        return
    for one in measured:
        print("\n".join([*as_table(one), *filter(None, [one.get("langsmith_url")]), ""]))


if __name__ == "__main__":
    main()
