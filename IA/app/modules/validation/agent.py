"""The Validation Agent: a loop that the model steers, and that the code bounds.

    prepare > assess > decide ─┬─> consult > assess …   the model wants to read more
                               ├─> assess               its decision was refused
                               ├─> ask_review           it asks a person
                               └─> the end              a verdict, or a limit

`assess` is the only call to a model: one answer says both what the observations show and what to
do next. `decide` follows it, refuses it, or stops the run. The model never routes the graph.
"""

import re
import time
from collections.abc import Iterable, Mapping
from typing import Any
from uuid import UUID

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt

from app.ai.errors import LlmError, LlmErrorCode
from app.ai.schemas.llm import RunUsage
from app.core.redaction import redact_content
from app.modules.agent_harness.enums import WorkflowName
from app.modules.agent_harness.workflow import AgentContext, Workflow
from app.modules.context.contracts import Context
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.schemas import NewMemory
from app.modules.tools.errors import ToolError, ToolErrorCode
from app.modules.tracing.recorder import tell
from app.modules.validation import service
from app.modules.validation.definition import AGENT
from app.modules.validation.enums import (
    Category,
    Limitation,
    NextStep,
    Problem,
    ReferenceKind,
    Source,
    Termination,
    Verdict,
)
from app.modules.validation.grounding import ground, tidied, unescaped
from app.modules.validation.prompts import STOPPED, answer_for, seen_by_the_code, task
from app.modules.validation.reading import Reader
from app.modules.validation.rules import (
    ATTACKS,
    EFFECTS,
    FORMAL,
    UNPROVEN,
    against,
    category_of,
    names_another,
    other_exchanges,
    problem_of,
    proven,
    reports_an_absence,
    wanted_by,
)
from app.modules.validation.schemas import (
    MAX_EXCERPT,
    MAX_EXCERPTS,
    MAX_JUSTIFICATION,
    MAX_OPEN_QUESTION,
    MAX_OPEN_QUESTIONS,
    Decision,
    EvidenceReference,
    HumanVerdict,
    KnowledgeReference,
    Proposal,
    ValidationParameters,
    ValidationResult,
    ValidationState,
)

type Update = dict[str, object]

# The model answered something else than a decision: it may do better when it is told.
_UNREADABLE = frozenset({LlmErrorCode.INVALID_OUTPUT, LlmErrorCode.OUTPUT_TRUNCATED})
_KNOWLEDGE = frozenset({ReferenceKind.RULE, ReferenceKind.PASSAGE})
_QUESTION = "VERDICT"
_NEXT_SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")


class _Steps:
    """The nodes, for one execution."""

    def __init__(self) -> None:
        self._started = time.monotonic()
        self._reader = Reader()

    async def prepare(self, state: ValidationState, runtime: Runtime[AgentContext]) -> Update:
        finding = await self._reader.finding(runtime.context, state.finding_id)
        category = category_of(finding.plugin_id)
        if category is None:
            return {"termination": Termination.UNSUPPORTED_CATEGORY.value}
        skill = runtime.context.model.select_skill(AGENT.skills[category])
        return {
            "category": category.value,
            "skill": skill.model_dump(),
            "absence": reports_an_absence(finding.plugin_id),
            "effect": finding.plugin_id in EFFECTS,
        }

    async def assess(self, state: ValidationState, runtime: Runtime[AgentContext]) -> Update:
        """One question to the model, with what was read so far and nothing of its answers."""
        blocks = await self._reader.blocks(runtime.context, state)
        update: Update = {"iteration": state.iteration + 1, "answer": None}
        try:
            reply = await runtime.context.model.answer(
                AGENT.profile, Context(task(state), blocks, state.skill), answer_for(state)
            )
        except LlmError as error:
            if error.code is LlmErrorCode.CALL_LIMIT_REACHED:
                return {"termination": Termination.MODEL_CALL_LIMIT.value}
            if error.code not in _UNREADABLE:
                raise
            return update
        answer = reply.value
        if answer.decision is NextStep.CONTINUE:
            # It is not a result: only where to go is kept.
            answer = answer.model_copy(update={"assessment": ""})
        unseen = {*reply.left_out, *self._reader.lost}
        answer = tidied(answer, blocks, unseen, state.references)
        return update | {
            "answer": answer.model_dump(mode="json"),
            # Now: the next step no longer has what was read.
            "grounds": ground(answer, blocks, unseen).model_dump(),
            "left_out": sorted(unseen),
        }

    async def decide(self, state: ValidationState, runtime: Runtime[AgentContext]) -> Update:
        """Follows the decision, refuses it, or ends the run. No model is asked."""
        usage = await runtime.context.model.spent()
        if state.termination:
            return _stop(state, state.termination, usage)
        answer, problem = state.answer, problem_of(state.answer, state)
        if answer and not problem and answer.decision is not NextStep.CONTINUE:
            return _conclude(state, answer, usage)
        questions = _questions(answer.open_questions) if answer else state.open_questions
        # To read the others is the work of the code: it is not held against the model.
        refusals = state.refusals + (problem not in {None, Problem.OTHERS_UNREAD})
        update: Update = {
            "answer": None,
            "refused": problem and problem.value,
            "refusals": refusals,
            "unseen_told": state.unseen_told or problem is Problem.UNSEEN_DETAIL,
            "refused_verdicts": state.refused_verdicts
            + ([answer.verdict] if problem and answer and answer.verdict else []),
            "open_questions": questions,
            "unproven": state.unproven or problem in UNPROVEN,
            "wanted": [],
        }
        if limit := self._limit(refusals, state.iteration, usage):
            if answer and problem in FORMAL:
                return _conclude(state, answer, usage)
            stopped = state.model_copy(update={"open_questions": questions, "refused": problem})
            return update | _stop(stopped, limit, usage)
        wanted = other_exchanges(state) if problem is Problem.OTHERS_UNREAD else []
        if answer and not problem and (asked := wanted_by(answer, state)):
            wanted = [asked]
        update["wanted"] = [one.model_dump(mode="json") for one in wanted]
        _trace(state, usage, refused=problem and problem.value)
        return update

    def _limit(self, refusals: int, iteration: int, usage: RunUsage) -> Termination | None:
        """May the model be asked again? The model has no say in it."""
        if refusals >= AGENT.max_refusals:
            return Termination.INVALID_DECISIONS
        if iteration >= AGENT.max_iterations:
            return Termination.ITERATION_LIMIT
        if usage.calls >= AGENT.limits.llm_calls:
            return Termination.MODEL_CALL_LIMIT
        if usage.tokens >= AGENT.max_tokens:
            return Termination.TOKEN_LIMIT
        if time.monotonic() - self._started >= AGENT.max_seconds:
            return Termination.TIME_LIMIT
        return None

    async def consult(self, state: ValidationState, runtime: Runtime[AgentContext]) -> Update:
        consulted, references = state.consulted, state.references
        try:
            for wanted in state.wanted:
                known = state.model_copy(update={"references": references})
                done, references = await self._reader.consult(runtime.context, known, wanted)
                consulted = [*consulted, done]
        except ToolError as error:
            if error.code is not ToolErrorCode.TOOL_CALL_LIMIT_REACHED:
                raise
            return {"termination": Termination.TOOL_CALL_LIMIT.value}
        # Another exchange may fit, or prove, where the first one did not. Nothing else changes
        # that.
        again = any(one.source is Source.EXCHANGE for one in state.wanted)
        return {
            "left_out": [] if again else state.left_out,
            "unproven": state.unproven and not again,
            "consulted": [one.model_dump(mode="json") for one in consulted],
            "references": {name: one.model_dump(mode="json") for name, one in references.items()},
            "wanted": [],
        }


async def ask_review(state: ValidationState) -> Update:
    """The text of the proposal is in `finding_analyses`, where it is erased with the finding."""
    answer = interrupt({"kind": _QUESTION, "findingId": state.finding_id})
    return {"review": HumanVerdict.model_validate(answer).model_dump(mode="json")}


def after_preparation(state: ValidationState) -> str:
    return "decide" if state.termination else "assess"


def after_consultation(state: ValidationState) -> str:
    return "decide" if state.termination else "assess"


def after_decision(state: ValidationState) -> str:
    if state.termination is Termination.ESCALATED:
        return "ask_review"
    if state.termination:
        return END
    return "consult" if state.wanted else "assess"


def _trace(state: ValidationState, usage: RunUsage, **more: str | None) -> None:
    """Codes and counts. Neither a reference nor a text of the model."""
    answer = state.answer
    goes_on = answer and answer.decision is NextStep.CONTINUE
    wanted = wanted_by(answer, state) if answer and goes_on else None
    tell(
        iteration=state.iteration,
        decision=answer.decision.value if answer else None,
        source=wanted.source.value if wanted else None,
        calls=usage.calls,
        tokens=usage.tokens,
        **more,
    )


def _conclude(state: ValidationState, answer: Decision, usage: RunUsage) -> Update:
    read_by = _read_by(state)
    cited = [state.references[name] for name in answer.supporting]
    if answer.verdict is Verdict.FALSE_POSITIVE and any(one.quote_found for one in cited):
        read_by["limitations"].append(Limitation.QUOTE_IN_ANSWER)
    escalated = answer.decision is NextStep.ESCALATE
    termination = Termination.ESCALATED if escalated else Termination.CONCLUDED
    # An agent that asks a person has no verdict of its own.
    verdict = Verdict.INCONCLUSIVE if escalated or not answer.verdict else answer.verdict
    # What the model cites, and what the code found against it, even among what supports it.
    opposite = against(verdict, state)
    contradicting = [*answer.contradicting, *opposite]
    sure = [] if escalated else proven(answer.verdict, answer.supporting, state)
    # Without a verdict, all that it saw helps the person who decides.
    told = _seen(state, state.references if verdict is Verdict.INCONCLUSIVE else sure)
    # The reason of the code is enough: a text that names what nothing holds, or another verdict, is
    # not kept with it.
    unseen = state.grounds.unseen and not sure
    if unseen:
        read_by["limitations"].append(Limitation.UNSEEN_DETAIL)
    wrong = sure and (state.grounds.unseen or names_another(answer))
    said = "" if wrong else _redacted(answer.assessment)
    proposal = Proposal(
        justification=f"{_cut(said, MAX_JUSTIFICATION - len(told) - 1)} {told}".strip(),
        supporting=_evidence(state, [n for n in answer.supporting if n not in opposite]),
        contradicting=_evidence(state, contradicting),
        excerpts=[]
        if state.grounds.missing or (state.grounds.beside and sure)
        else _excerpts(answer.excerpts),
        knowledge=[
            KnowledgeReference(
                reference=name, kind=known.kind, title=known.title or known.id, url=known.url
            )
            for name in dict.fromkeys(answer.knowledge)
            if (known := state.references[name]).kind in _KNOWLEDGE
        ],
        open_questions=_questions(answer.open_questions),
        requires_review=verdict in AGENT.reviewed
        or state.category in ATTACKS
        # Whether a text is a leak or an example is a matter of reading.
        or (state.category is Category.INFORMATION_DISCLOSURE and not sure)
        or unseen
        or any(known.altered for known in state.references.values())
        or any(earlier is not verdict for earlier in state.refused_verdicts)
        or bool(contradicting),
        **read_by,
    )
    return _end(state, termination, verdict, proposal, usage)


def _seen(state: ValidationState, names: Iterable[str]) -> str:
    return " ".join(dict.fromkeys(seen_by_the_code(state, names)))


def _stop(state: ValidationState, termination: Termination, usage: RunUsage) -> Update:
    """Without a verdict of the model. It is not a failure of the run."""
    proposal = Proposal(
        justification=f"{STOPPED[termination]} {_seen(state, state.references)}".strip(),
        open_questions=_questions(state.open_questions),
        requires_review=True,
        **_read_by(state),
    )
    return _end(state, termination, Verdict.INCONCLUSIVE, proposal, usage)


def _end(
    state: ValidationState,
    termination: Termination,
    verdict: Verdict,
    proposal: Proposal,
    usage: RunUsage,
) -> Update:
    _trace(
        state,
        usage,
        refused=state.refused.value if state.refused and termination not in _DECIDED else None,
        verdict=verdict.value,
        termination=termination.value,
    )
    return {
        "answer": None,
        "wanted": [],
        "termination": termination.value,
        "verdict": verdict.value,
        "proposal": proposal.model_dump(mode="json"),
    }


_DECIDED = frozenset({Termination.CONCLUDED, Termination.ESCALATED})


def _read_by(state: ValidationState) -> dict[str, Any]:
    evidence = [r for r in state.references.values() if r.kind is ReferenceKind.EVIDENCE]
    alerts = [done for done in state.consulted if done.source is Source.EVIDENCE]
    limitations = {
        Limitation.NO_STORED_EXCHANGE: bool(alerts)
        and not any(one.has_exchange or one.exchange_read for one in evidence),
        Limitation.MORE_ALERTS: any(done.total > done.found for done in alerts),
        Limitation.SOURCE_UNAVAILABLE: any(done.failed for done in state.consulted),
        Limitation.ALTERED_EVIDENCE: any(one.altered for one in evidence),
        Limitation.CONTEXT_TOO_SMALL: bool(state.left_out),
        Limitation.NOTHING_QUOTED: state.category in ATTACKS
        and bool(evidence)
        and not any(one.quoted for one in evidence),
    }
    return {
        "consulted": state.consulted,
        "memories": [r.id for r in state.references.values() if r.kind is ReferenceKind.MEMORY],
        "limitations": [name for name, holds in limitations.items() if holds],
    }


def _evidence(state: ValidationState, names: list[str]) -> list[EvidenceReference]:
    return [
        EvidenceReference(
            reference=name,
            alert_id=UUID(state.references[name].id),
            exchange_read=state.references[name].exchange_read,
        )
        for name in dict.fromkeys(names)
    ]


def _excerpts(copied: list[str]) -> list[str]:
    said = [_cut(redact_content(unescaped(text).strip()), MAX_EXCERPT) for text in copied]
    return [text for text in dict.fromkeys(said) if text][:MAX_EXCERPTS]


def _questions(asked: list[str]) -> list[str]:
    said = [_cut(_redacted(question), MAX_OPEN_QUESTION) for question in asked]
    return [question for question in said if question][:MAX_OPEN_QUESTIONS]


def _redacted(text: str) -> str:
    """A header is hidden up to the end of its line. In a text, the next sentence is not its value:
    the reader would lose the reason."""
    lines = _NEXT_SENTENCE.sub("\r", text.strip())
    return redact_content(lines).replace("\r", " ")


def _cut(text: str, most: int) -> str:
    return text if len(text) <= most else f"{text[: most - 1]}…"


def leave(values: Mapping[str, Any]) -> list[NewMemory]:
    """A proposal of the agent stays a proposal. Only the answer of a person is more than that."""
    state = ValidationState.model_validate(values)
    if state.proposal is None or state.verdict is None:
        return []
    finding_id = UUID(state.finding_id)
    if state.review:
        return [service.decided(finding_id, state.verdict, state.proposal, state.review)]
    if state.termination is not Termination.CONCLUDED:
        return []
    said = f"The agent proposed {state.verdict}. {state.proposal.justification}"
    return [service.remembered(finding_id, MemoryStatus.PROPOSAL, said, state.proposal)]


def build() -> StateGraph[ValidationState, AgentContext, ValidationState, ValidationState]:
    steps = _Steps()
    graph = StateGraph(ValidationState, context_schema=AgentContext)
    graph.add_node("prepare", steps.prepare)
    graph.add_node("assess", steps.assess)
    graph.add_node("decide", steps.decide)
    graph.add_node("consult", steps.consult)
    graph.add_node("ask_review", ask_review)
    graph.add_edge(START, "prepare")
    graph.add_conditional_edges("prepare", after_preparation, ["assess", "decide"])
    graph.add_edge("assess", "decide")
    graph.add_conditional_edges("decide", after_decision, ["assess", "consult", "ask_review", END])
    graph.add_conditional_edges("consult", after_consultation, ["assess", "decide"])
    graph.add_edge("ask_review", END)
    return graph


FINDING_VALIDATION = Workflow(
    name=WorkflowName.FINDING_VALIDATION,
    version=AGENT.workflow_version,
    build=build,
    parameters=ValidationParameters,
    result=ValidationResult,
    answers={_QUESTION: HumanVerdict},
    tools=AGENT.tools,
    permissions=AGENT.permissions,
    memories=leave,
    record=service.record,
    limits=AGENT.limits,
)
