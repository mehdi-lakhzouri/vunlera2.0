"""What the code decides instead of the model: what is supported, and what a verdict needs."""

from app.modules.validation.enums import (
    Category,
    NextStep,
    Problem,
    ReferenceKind,
    Source,
    Verdict,
)
from app.modules.validation.schemas import Consultation, Decision, Reference, ValidationState

# By the number of the rule of ZAP. Another one is not supported, and no model is asked.
_CATEGORIES: dict[Category, frozenset[int]] = {
    Category.SECURITY_HEADERS: frozenset(
        {10015, 10019, 10020, 10021, 10035, 10038, 10055, 10063, 90004}
    ),
    Category.COOKIES: frozenset({10010, 10011, 10054, 90033}),
    Category.INFORMATION_DISCLOSURE: frozenset(
        {2, 10009, 10023, 10024, 10025, 10027, 10036, 10037, 10039, 10052, 10056, 10057, 10061}
        | {10062, 10096, 10097, 10099, 90022}
    ),
    Category.MIXED_CONTENT: frozenset({10040}),
    Category.CORS: frozenset({10098, 40040}),
}
# They report that a header or an attribute is absent: what the scanner quotes cannot show it.
_ABSENCES = frozenset({10010, 10011, 10015, 10019, 10020, 10021, 10035, 10038, 10054, 10063, 90004})

# In words. A model that has nothing to say writes the name of its decision.
_SHORTEST_ASSESSMENT = 3


def category_of(plugin_id: int) -> Category | None:
    return next((name for name, rules in _CATEGORIES.items() if plugin_id in rules), None)


def reports_an_absence(plugin_id: int) -> bool:
    return plugin_id in _ABSENCES


def readable(state: ValidationState) -> list[Consultation]:
    """All that the model may ask for, whether it was read or not."""
    sources = [Consultation(source=source) for source in Source if source is not Source.EXCHANGE]
    return sources + [
        Consultation(source=Source.EXCHANGE, reference=name)
        for name, reference in state.references.items()
        if reference.has_exchange
    ]


def unread(state: ValidationState) -> list[Consultation]:
    done = {one.label for one in state.consulted}
    return [one for one in readable(state) if one.label not in done]


def may_conclude(state: ValidationState) -> bool:
    """Not before the evidence was asked for, and one exchange when some are stored.

    In any order, and among whatever else the model wants to read. Not to look is not a reason to
    abstain.
    """
    asked = {one.source for one in state.consulted}
    stored = any(reference.has_exchange for reference in state.references.values())
    return Source.EVIDENCE in asked and (Source.EXCHANGE in asked or not stored)


def wanted_by(answer: Decision, state: ValidationState) -> Consultation | None:
    return next((one for one in unread(state) if one.label == answer.source), None)


def may_prove(state: ValidationState) -> bool:
    """Is an evidence that was read, and that has room, able to prove something? Whatever it says.

    What proves a FALSE_POSITIVE is of the kind that proves a TRUE_POSITIVE too.
    """
    return any(
        known.kind is ReferenceKind.EVIDENCE
        and _unproven(Verdict.TRUE_POSITIVE, [name], state) is None
        for name, known in state.references.items()
    )


def problem_of(answer: Decision | None, state: ValidationState) -> Problem | None:
    """None: the decision can be followed. No text of the model is judged here."""
    if answer is None:
        return Problem.UNREADABLE
    if answer.decision is NextStep.CONTINUE:
        return _of_the_reading(answer, state)
    if not may_conclude(state):
        return Problem.TOO_EARLY
    return (
        _of_the_conclusion(answer)
        or _of_the_references(answer, state)
        or _of_the_verdict(answer, state)
    )


def _of_the_reading(answer: Decision, state: ValidationState) -> Problem | None:
    if wanted_by(answer, state):
        return None
    read = any(one.label == answer.source for one in state.consulted)
    return Problem.ALREADY_READ if read else Problem.NO_SOURCE


def _of_the_conclusion(answer: Decision) -> Problem | None:
    if len(answer.assessment.split()) < _SHORTEST_ASSESSMENT:
        return Problem.NO_ASSESSMENT
    asks = any(question.strip() for question in answer.open_questions)
    if answer.decision is NextStep.ESCALATE:
        return None if asks or answer.contradicting else Problem.NO_OPEN_QUESTION
    if answer.verdict is Verdict.INCONCLUSIVE and not asks:
        return Problem.NO_OPEN_QUESTION
    if answer.verdict is Verdict.FALSE_POSITIVE and asks:
        # What is missing never makes a false positive.
        return Problem.FALSE_POSITIVE_UNPROVEN
    return None if answer.verdict else Problem.NO_VERDICT


def _of_the_references(answer: Decision, state: ValidationState) -> Problem | None:
    """What it cites was read during this run, for this finding, and is of the right kind."""
    evidence = [*answer.supporting, *answer.contradicting]
    if any(name not in state.references for name in [*evidence, *answer.knowledge]):
        return Problem.UNKNOWN_REFERENCE
    if any(state.references[name].kind is not ReferenceKind.EVIDENCE for name in evidence):
        return Problem.NOT_EVIDENCE
    if set(answer.supporting) & set(answer.contradicting):
        return Problem.BOTH_WAYS
    return None


def _of_the_verdict(answer: Decision, state: ValidationState) -> Problem | None:
    if answer.decision is NextStep.ESCALATE or answer.verdict in {None, Verdict.INCONCLUSIVE}:
        return None
    return _unproven(answer.verdict, answer.supporting, state)


def _unproven(
    verdict: Verdict | None, supporting: list[str], state: ValidationState
) -> Problem | None:
    """Is this evidence of the kind that proves this verdict? What it says is for the model."""
    cited = [state.references[name] for name in supporting]
    if not cited:
        return Problem.NO_EVIDENCE
    stored = any(reference.has_exchange for reference in state.references.values())
    if stored and not any(reference.exchange_read for reference in cited):
        return Problem.EXCHANGE_NOT_READ
    if problem := _unshown(verdict, cited, state.absence):
        return problem
    in_view = [_in_view(name, state) for name in supporting]
    return Problem.NO_ROOM if _unshown(verdict, in_view, state.absence) else None


def _unshown(verdict: Verdict | None, cited: list[Reference], absence: bool) -> Problem | None:
    whole = any(reference.exchange_read and reference.headers_whole for reference in cited)
    if verdict is Verdict.FALSE_POSITIVE:
        return None if whole else Problem.FALSE_POSITIVE_UNPROVEN
    if absence:
        return None if whole else Problem.ABSENCE_UNPROVEN
    seen = any(reference.exchange_read or reference.quoted for reference in cited)
    return None if seen else Problem.NO_EVIDENCE


def _in_view(name: str, state: ValidationState) -> Reference:
    """Without what was read, and did not fit in the request that the model answered."""
    known = state.references[name]
    exchange, quote = f"{Source.EXCHANGE} of {name}", f"{Source.EVIDENCE} of {name}"
    return known.model_copy(
        update={
            "exchange_read": known.exchange_read and exchange not in state.left_out,
            "quoted": known.quoted and quote not in state.left_out,
        }
    )
