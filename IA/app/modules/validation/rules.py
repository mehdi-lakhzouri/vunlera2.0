"""What the code decides instead of the model: what is supported, and what a verdict needs."""

import re
from collections.abc import Iterable

from app.modules.validation.enums import (
    Category,
    Check,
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
    Category.SQL_INJECTION: frozenset({40018, 40019, 40020, 40021, 40022, 40024, 40027}),
    Category.CROSS_SITE_SCRIPTING: frozenset({40012, 40014, 40026, 40031}),
    # Those whose weakness OWASP counts in A01:2025, and those of the add-on Access Control Testing:
    # listings, path traversal, redirections, forged requests, hidden files, bypasses of a 403.
    Category.BROKEN_ACCESS_CONTROL: frozenset(
        {0, 6, 10028, 10033, 10101, 10102, 10202, 20019, 40035, 40038}
    ),
    # Of the add-on Active scanner rules (beta), with the service that the callbacks need.
    Category.SERVER_SIDE_REQUEST_FORGERY: frozenset({40046}),
}
SUPPORTED = frozenset[int]().union(*_CATEGORIES.values())
# What the scanner reports comes from what it sent, or from what somebody may do with it. A person
# always looks at the verdict.
ATTACKS = frozenset(
    {
        Category.SQL_INJECTION,
        Category.CROSS_SITE_SCRIPTING,
        Category.BROKEN_ACCESS_CONTROL,
        Category.SERVER_SIDE_REQUEST_FORGERY,
    }
)
# They report that a header or an attribute is absent: what the scanner quotes cannot show it.
_ABSENCES = frozenset({10010, 10011, 10015, 10019, 10020, 10021, 10035, 10038, 10054, 10063, 90004})
# They quote what their attack changed in the answer. When they quote nothing, they compared pages,
# measured a time or were called back: no answer shows it.
EFFECTS = (
    _CATEGORIES[Category.SQL_INJECTION] | _CATEGORIES[Category.SERVER_SIDE_REQUEST_FORGERY] | {6}
)

# The verdict that the code sees in a stored answer. Not for `QUOTE_RETURNED`: a page may hold the
# same words by itself.
_PROVES = {
    Check.ABSENT: Verdict.TRUE_POSITIVE,
    Check.SENT: Verdict.TRUE_POSITIVE,
    Check.MARKUP_RETURNED: Verdict.TRUE_POSITIVE,
    Check.LEADS_OUT: Verdict.TRUE_POSITIVE,
    Check.PRESENT: Verdict.FALSE_POSITIVE,
    Check.NO_VERSION: Verdict.FALSE_POSITIVE,
    Check.MARKUP_ENCODED: Verdict.FALSE_POSITIVE,
    Check.STAYS_IN: Verdict.FALSE_POSITIVE,
}

# What was read does not prove the verdict, and no other words would.
UNPROVEN = frozenset(
    {
        Problem.FALSE_POSITIVE_UNPROVEN,
        Problem.ATTACK_UNPROVEN,
        Problem.ABSENCE_UNPROVEN,
        Problem.NO_ROOM,
    }
)

# The rest of the decision holds: when nothing else can be asked, it is worth more than no result.
# Its reader is told.
FORMAL = frozenset({Problem.NO_OPEN_QUESTION, Problem.UNSEEN_DETAIL})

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


def other_exchanges(state: ValidationState) -> list[Consultation]:
    return [one for one in unread(state) if one.source is Source.EXCHANGE]


def may_prove(state: ValidationState) -> bool:
    """Is an evidence that was read, and that has room, able to prove something? Whatever it says.

    What proves a FALSE_POSITIVE is of the kind that proves a TRUE_POSITIVE too.
    """
    return any(
        known.kind is ReferenceKind.EVIDENCE
        and _unproven(Verdict.TRUE_POSITIVE, [name], state) is None
        for name, known in state.references.items()
    )


def against(verdict: Verdict | None, state: ValidationState) -> list[str]:
    """The evidence where the code saw the opposite of the verdict, cited or not."""
    if verdict is None or verdict is Verdict.INCONCLUSIVE:
        return []
    return [name for name, known in state.references.items() if _denies(known.check, verdict)]


def proven(verdict: Verdict | None, names: Iterable[str], state: ValidationState) -> list[str]:
    """Of these, the evidence where the code saw the verdict by itself."""
    return [name for name in names if _shown_by_the_code(verdict, state.references[name])]


def ruled_out(state: ValidationState) -> set[Verdict]:
    """Of the verdicts that were refused once, those that the code denies whatever they cite."""
    read = {name for name, known in state.references.items() if known.exchange_read}
    denied = {Verdict.FALSE_POSITIVE} if against(Verdict.FALSE_POSITIVE, state) else set[Verdict]()
    if read and read <= {*against(Verdict.TRUE_POSITIVE, state)}:
        denied.add(Verdict.TRUE_POSITIVE)
    return denied & {*state.refused_verdicts}


def _shown_by_the_code(verdict: Verdict | None, known: Reference) -> bool:
    return verdict is not None and known.check is not None and _PROVES.get(known.check) is verdict


def _denies(check: Check | None, verdict: Verdict) -> bool:
    if check is Check.QUOTE_RETURNED:
        return verdict is Verdict.FALSE_POSITIVE
    return check is not None and _PROVES[check] is not verdict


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
        or _of_the_question(answer)
        or _of_the_others(answer, state)
        or _of_the_words(answer, state)
    )


def _of_the_reading(answer: Decision, state: ValidationState) -> Problem | None:
    if wanted_by(answer, state):
        return None
    read = any(one.label == answer.source for one in state.consulted)
    return Problem.ALREADY_READ if read else Problem.NO_SOURCE


def _of_the_conclusion(answer: Decision) -> Problem | None:
    if len(answer.assessment.split()) < _SHORTEST_ASSESSMENT:
        return Problem.NO_ASSESSMENT
    if answer.decision is NextStep.ESCALATE:
        return None
    if answer.verdict is None:
        return Problem.NO_VERDICT
    return None


def names_another(answer: Decision) -> bool:
    """Its text and its verdict do not say the same thing."""
    return answer.decision is NextStep.COMPLETE and any(
        one in answer.assessment for one in Verdict if one is not answer.verdict
    )


_EVIDENCE = re.compile(r"\bE\d+\b")


def _of_the_references(answer: Decision, state: ValidationState) -> Problem | None:
    """What it cites was read during this run, for this finding, and is of the right kind."""
    evidence = [*answer.supporting, *answer.contradicting, *_EVIDENCE.findall(answer.assessment)]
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
    if problem := _unproven(answer.verdict, answer.supporting, state):
        return problem
    opposite = {*against(answer.verdict, state)}
    if answer.verdict is Verdict.FALSE_POSITIVE:
        # The weakness of one page is enough, whatever the others show.
        if opposite:
            return Problem.CONTRADICTED
        # What is missing never makes a false positive.
        sure = proven(answer.verdict, answer.supporting, state)
        return Problem.QUESTION_LEFT if answer.open_questions and not sure else None
    # Another page may differ: it does not refuse the verdict, and its reader is told. Those where
    # the code sees nothing are on no side.
    telling = {name for name in answer.supporting if state.references[name].check}
    return Problem.CONTRADICTED if telling and telling <= opposite else None


def _of_the_question(answer: Decision) -> Problem | None:
    """To have no verdict is a result when it says what is missing."""
    if answer.decision is NextStep.ESCALATE:
        told = bool(answer.open_questions or answer.contradicting)
    else:
        told = bool(answer.open_questions) or answer.verdict is not Verdict.INCONCLUSIVE
    return None if told else Problem.NO_OPEN_QUESTION


def _of_the_words(answer: Decision, state: ValidationState) -> Problem | None:
    """Does the text come from the evidence? See `grounding.py`."""
    # When the code saw it by itself, a wrong copy or a wrong text is only left out.
    sure = proven(answer.verdict, answer.supporting, state)
    if not sure and names_another(answer):
        return Problem.OTHER_VERDICT
    if (
        answer.decision is NextStep.COMPLETE
        and answer.verdict is not Verdict.INCONCLUSIVE
        and not sure
        and (problem := _of_the_excerpts(answer, state))
    ):
        return problem
    return Problem.UNSEEN_DETAIL if state.grounds.unseen and not state.unseen_told else None


def _of_the_others(answer: Decision, state: ValidationState) -> Problem | None:
    """A false positive is about every alert: one page that shows the weakness is enough."""
    denies = answer.decision is NextStep.COMPLETE and answer.verdict is Verdict.FALSE_POSITIVE
    return Problem.OTHERS_UNREAD if denies and other_exchanges(state) else None


def _of_the_excerpts(answer: Decision, state: ValidationState) -> Problem | None:
    grounds = state.grounds
    # Nothing can be copied from what is absent.
    absent = answer.verdict is Verdict.TRUE_POSITIVE and state.absence
    if not grounds.given:
        return None if absent else Problem.NO_EXCERPT
    if grounds.missing:
        return Problem.EXCERPT_NOT_FOUND
    if absent:
        return None
    if not _is_of_the_application(state):
        quoted = any(state.references[name].quoted for name in answer.supporting)
        attack = state.category in ATTACKS
        return Problem.ATTACK_UNPROVEN if attack and not quoted else Problem.NOT_THE_ANSWER
    # A false positive of another family may be explained by anything in the page, such as a title
    # that says what the page is. A person reads it.
    close = state.category in ATTACKS or answer.verdict is Verdict.TRUE_POSITIVE
    if grounds.beside and close:
        return Problem.BESIDE_THE_POINT
    # The form without a token does not show that there is one.
    refuted = answer.verdict is Verdict.FALSE_POSITIVE and state.category in ATTACKS
    return Problem.ONLY_REPORTED if refuted and grounds.reported else None


def _is_of_the_application(state: ValidationState) -> bool:
    """The words come from its stored answer, or from what the scanner quoted of it.

    What the scanner says that it found shows nothing. For an attack, only the answer does: not
    what was sent, nor a page that repeats it, unless this is the weakness.
    """
    grounds = state.grounds
    if state.category not in ATTACKS:
        # The weakness may be in an address, such as an e-mail in its query.
        return grounds.in_answer or grounds.in_quote or grounds.in_request
    echo = grounds.echo and state.category is not Category.CROSS_SITE_SCRIPTING
    return grounds.in_answer and not echo


def _unproven(
    verdict: Verdict | None, supporting: list[str], state: ValidationState
) -> Problem | None:
    """Is this evidence of the kind that proves this verdict? What it says is for the model."""
    sound = [name for name in supporting if not state.references[name].altered]
    cited = [state.references[name] for name in sound]
    if not cited:
        return Problem.NO_EVIDENCE
    stored = any(reference.has_exchange for reference in state.references.values())
    if stored and not any(reference.exchange_read for reference in cited):
        return Problem.EXCHANGE_NOT_READ
    if problem := _unshown(verdict, cited, state):
        return problem
    in_view = [_in_view(name, state) for name in sound]
    return Problem.NO_ROOM if _unshown(verdict, in_view, state) else None


def _unshown(
    verdict: Verdict | None, cited: list[Reference], state: ValidationState
) -> Problem | None:
    if any(reference.check in _PROVES for reference in cited):
        # The code saw it, or the opposite: this is then a contradiction, and not a lack of proof.
        return None
    read = any(reference.exchange_read for reference in cited)
    whole = any(reference.exchange_read and reference.headers_whole for reference in cited)
    if verdict is Verdict.FALSE_POSITIVE:
        # Without its quote in the answer, the scanner compared pages, measured a time, or saw
        # something that was not kept: this answer does not show that it was wrong.
        # What is hidden is not explained either: it was taken for a secret.
        explained = not any(one.hidden for one in cited) and (
            state.category not in ATTACKS or any(one.quote_found for one in cited)
        )
        return None if whole and explained else Problem.FALSE_POSITIVE_UNPROVEN
    if state.absence:
        return None if whole else Problem.ABSENCE_UNPROVEN
    if state.category in ATTACKS:
        return None if any(_may_show(one, state) for one in cited) else Problem.ATTACK_UNPROVEN
    return None if read or any(one.quoted for one in cited) else Problem.NO_EVIDENCE


def _may_show(known: Reference, state: ValidationState) -> bool:
    """Is the attack in this answer? What the scanner quotes is only what it says."""
    if state.effect:
        return known.check is Check.QUOTE_RETURNED
    if state.category is Category.CROSS_SITE_SCRIPTING:
        # Not when the browser built it, or when it came back in another page.
        return known.quote_found
    return known.exchange_read


def _in_view(name: str, state: ValidationState) -> Reference:
    """Without what was read, and did not fit in the request that the model answered."""
    known = state.references[name]
    exchange, quote = f"{Source.EXCHANGE} of {name}", f"{Source.EVIDENCE} of {name}"
    return known.model_copy(
        update={
            "exchange_read": known.exchange_read and exchange not in state.left_out,
            "check": None if exchange in state.left_out else known.check,
            "quoted": known.quoted and quote not in state.left_out,
        }
    )
