"""What the code decides instead of the model: what is supported, and what a verdict needs."""

import re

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

# The header that a rule did not see, by its alert. The other alerts are about its value.
_HEADERS = {
    "10019-1": "content-type",
    "10020-1": "x-frame-options",
    "10021": "x-content-type-options",
    "10035-1": "strict-transport-security",
    "10038-1": "content-security-policy",
    "10063-1": "permissions-policy",
}
# The policy protects a page from framing without `X-Frame-Options`.
_FRAMING = re.compile(r"^content-security-policy:.*frame-ancestors", re.IGNORECASE | re.MULTILINE)
# These directives of a policy are not covered by its `default-src`. The scanner also reports one
# that allows everything: to find them all does not refute it.
_NO_FALLBACK = ("10055-13", {"frame-ancestors", "form-action", "base-uri"})
# The attribute of a cookie, the same way.
_ATTRIBUTES = {"10010": "httponly", "10011": "secure", "10054-1": "samesite"}

# In words. A model that has nothing to say writes the name of its decision.
_SHORTEST_ASSESSMENT = 3


def category_of(plugin_id: int) -> Category | None:
    return next((name for name, rules in _CATEGORIES.items() if plugin_id in rules), None)


def reports_an_absence(plugin_id: int) -> bool:
    return plugin_id in _ABSENCES


def is_absent(alert_ref: str, param: str | None, response_head: str) -> bool | None:
    """Do the whole headers of an answer lack what the rule reports as absent?

    None: they do not tell, or this rule is about something else. The model may only see what it
    expects: this does not depend on it.
    """
    # Some rules have a single alert, which ZAP numbers with or without a suffix.
    known = (alert_ref, alert_ref.partition("-")[0])
    lines = [line.partition(":") for line in response_head.splitlines()[1:]]
    values = [(name.strip().casefold(), value.strip().casefold()) for name, _, value in lines]
    if attribute := next((_ATTRIBUTES[ref] for ref in known if ref in _ATTRIBUTES), None):
        cookies = [
            {part.partition("=")[0].strip() for part in value.split(";")}
            for name, value in values
            if name == "set-cookie" and param and value.startswith(f"{param.casefold()}=")
        ]
        return any(attribute not in cookie for cookie in cookies) if cookies else None
    if alert_ref == _NO_FALLBACK[0]:
        policies = [value for name, value in values if name == "content-security-policy"]
        given = {part.split()[0] for part in re.split("[;,]", ";".join(policies)) if part.strip()}
        return True if policies and _NO_FALLBACK[1] - given else None
    header = next((_HEADERS[ref] for ref in known if ref in _HEADERS), None)
    if header is None:
        return None
    found = [value for name, value in values if name == header]
    if header == "x-frame-options" and _FRAMING.search(response_head):
        return None
    if header == "x-content-type-options":
        return "nosniff" not in found
    return not found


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


def against(verdict: Verdict | None, state: ValidationState) -> list[str]:
    """The evidence whose stored headers say the opposite of the verdict, cited or not."""
    if verdict is None or verdict is Verdict.INCONCLUSIVE:
        return []
    opposite = verdict is Verdict.FALSE_POSITIVE
    return [name for name, known in state.references.items() if known.absent is opposite]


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
    asks = any(question.strip() for question in answer.open_questions)
    if answer.decision is NextStep.ESCALATE:
        return None if asks or answer.contradicting else Problem.NO_OPEN_QUESTION
    if answer.verdict is Verdict.INCONCLUSIVE and not asks:
        return Problem.NO_OPEN_QUESTION
    if answer.verdict is Verdict.FALSE_POSITIVE and asks:
        # What is missing never makes a false positive.
        return Problem.FALSE_POSITIVE_UNPROVEN
    if answer.verdict is None:
        return Problem.NO_VERDICT
    others = {*Verdict} - {answer.verdict}
    return Problem.OTHER_VERDICT if any(one in answer.assessment for one in others) else None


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
    # Another page may differ: it does not refuse the verdict, and its reader is told. Those whose
    # headers do not tell are on no side.
    telling = {name for name in answer.supporting if state.references[name].absent is not None}
    opposite = {*against(answer.verdict, state)}
    return Problem.CONTRADICTED if telling and telling <= opposite else None


def _of_the_words(answer: Decision, state: ValidationState) -> Problem | None:
    """Does the text come from the evidence? See `grounding.py`."""
    grounds = state.grounds
    if answer.decision is NextStep.COMPLETE and answer.verdict is not Verdict.INCONCLUSIVE:
        cited = [state.references[name] for name in answer.supporting]
        # Nothing can be copied from what is absent.
        absent = answer.verdict is Verdict.TRUE_POSITIVE and state.absence
        if not (grounds.given or absent):
            return Problem.NO_EXCERPT
        # When the code saw by itself that it is absent, a wrong copy is only left out.
        if grounds.missing and not (absent and any(one.absent for one in cited)):
            return Problem.EXCERPT_NOT_FOUND
        if state.category in ATTACKS and not _shows_an_attack(cited, state):
            quoted = any(one.quoted for one in cited)
            return Problem.NOT_THE_ANSWER if quoted else Problem.ATTACK_UNPROVEN
    return Problem.UNSEEN_DETAIL if grounds.unseen and not state.unseen_told else None


def _shows_an_attack(cited: list[Reference], state: ValidationState) -> bool:
    """The words come from the application: from its stored answer, or else from the quote.

    What the scanner says that it did, and what it sent, do not show that it worked. Nor does a
    page that repeats what was sent, unless this is the weakness.
    """
    grounds = state.grounds
    if grounds.echo and state.category is not Category.CROSS_SITE_SCRIPTING:
        return False
    kept = any(one.exchange_read for one in cited)
    return grounds.in_answer or (grounds.in_quote and not kept)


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
    if problem := _unshown(verdict, cited, state):
        return problem
    in_view = [_in_view(name, state) for name in supporting]
    return Problem.NO_ROOM if _unshown(verdict, in_view, state) else None


def _unshown(
    verdict: Verdict | None, cited: list[Reference], state: ValidationState
) -> Problem | None:
    whole = any(reference.exchange_read and reference.headers_whole for reference in cited)
    if verdict is Verdict.FALSE_POSITIVE:
        # Without a quote, the scanner compared pages or measured a time: one answer does not show
        # that it was wrong.
        explained = state.category not in ATTACKS or any(reference.quoted for reference in cited)
        return None if whole and explained else Problem.FALSE_POSITIVE_UNPROVEN
    if state.absence:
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
