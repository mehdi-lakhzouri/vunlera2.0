"""What the code decides about the decisions of the Validation Agent, without a model."""

from itertools import product

import pytest

from app.ai.providers.client import count_tokens
from app.core.config import Environment
from app.modules.agent_harness.workflows import find_workflow
from app.modules.skills.registry import get_registry
from app.modules.tools.catalog import REGISTRY
from app.modules.validation.agent import FINDING_VALIDATION
from app.modules.validation.definition import AGENT
from app.modules.validation.enums import (
    Category,
    Problem,
    ReferenceKind,
    Source,
    Termination,
    Verdict,
)
from app.modules.validation.prompts import _WHY, STOPPED, answer_for, task
from app.modules.validation.rules import category_of, problem_of, unread
from app.modules.validation.schemas import (
    Consultation,
    Decision,
    Grounds,
    Reference,
    ValidationState,
)

FINDING = "0b9c2f0e-0000-4000-8000-000000000001"
EVIDENCE = Reference(kind=ReferenceKind.EVIDENCE, id="1", quoted=True)
WHOLE = {"has_exchange": True, "exchange_read": True, "headers_whole": True}
# The words of the answer are those of the application.
COPIED = Grounds(given=True, in_answer=True)


def state(absence: bool = False, **evidence: object) -> ValidationState:
    return ValidationState(
        finding_id=FINDING,
        absence=absence,
        references={"E1": EVIDENCE.model_copy(update=evidence)},
        grounds=COPIED,
        consulted=[
            Consultation(source=Source.EVIDENCE),
            Consultation(source=Source.EXCHANGE, reference="E1"),
        ],
    )


def concluded(verdict: Verdict, *supporting: str, questions: tuple[str, ...] = ()) -> Decision:
    return Decision.model_validate(
        {
            "assessment": "The answer shows it.",
            "open_questions": [*questions],
            "decision": "COMPLETE",
            "source": None,
            "verdict": verdict,
            "excerpts": [],
            "supporting": [*supporting],
            "contradicting": [],
            "knowledge": [],
        }
    )


@pytest.mark.parametrize("known", [*product([False, True], repeat=5)])
@pytest.mark.parametrize("questions", [(), ("The answer.",)])
def test_what_is_missing_never_makes_a_false_positive(known, questions):
    """In any situation, whatever the model claims."""
    absence, quoted, has_exchange, exchange_read, headers_whole = known
    seen = state(
        absence,
        quoted=quoted,
        has_exchange=has_exchange,
        exchange_read=exchange_read,
        headers_whole=headers_whole,
    )
    accepted = (
        problem_of(concluded(Verdict.FALSE_POSITIVE, "E1", questions=questions), seen) is None
    )
    assert accepted == (exchange_read and headers_whole and not questions)
    assert problem_of(concluded(Verdict.FALSE_POSITIVE, questions=questions), seen) is not None
    confirmed = (
        problem_of(concluded(Verdict.TRUE_POSITIVE, "E1", questions=questions), seen) is None
    )
    if confirmed:
        assert exchange_read or (quoted and not absence and not has_exchange)
        assert not absence or headers_whole


def test_a_verdict_rests_on_what_the_model_had_in_front_of_it():
    seen = state(True, **WHOLE)
    confirmed = concluded(Verdict.TRUE_POSITIVE, "E1")
    assert problem_of(confirmed, seen) is None
    for left_out, problem in (
        ("RULE", None),
        ("EVIDENCE of E1", None),
        ("EXCHANGE of E10", None),
        ("EXCHANGE of E1", Problem.NO_ROOM),
    ):
        seen.left_out = [left_out]
        assert problem_of(confirmed, seen) is problem
    quoted = state()
    assert problem_of(confirmed, quoted) is None
    quoted.left_out = ["EVIDENCE of E1"]
    assert problem_of(confirmed, quoted) is Problem.NO_ROOM


@pytest.mark.parametrize("said", ["", "  ", "COMPLETE", "TRUE_POSITIVE."])
def test_a_verdict_says_why(said):
    silent = concluded(Verdict.TRUE_POSITIVE, "E1").model_copy(update={"assessment": said})
    assert problem_of(silent, state()) is Problem.NO_ASSESSMENT


def test_an_open_verdict_is_always_possible_when_it_says_what_is_missing():
    assert problem_of(concluded(Verdict.INCONCLUSIVE, questions=("The answer.",)), state()) is None
    assert problem_of(concluded(Verdict.INCONCLUSIVE), state()) is Problem.NO_OPEN_QUESTION


@pytest.mark.parametrize("verdict", [*Verdict])
def test_nothing_is_concluded_before_the_evidence_was_looked_at(verdict):
    concluding = concluded(verdict, "E1", questions=("The answer.",))
    blind = ValidationState(finding_id=FINDING)
    assert problem_of(concluding, blind) is Problem.TOO_EARLY
    seen = state(has_exchange=True)
    seen.consulted.pop()
    assert problem_of(concluding, seen) is Problem.TOO_EARLY
    # An exchange that could not be read is not waited for.
    seen.references["E1"] = EVIDENCE
    assert problem_of(concluding, seen) is not Problem.TOO_EARLY


@pytest.mark.parametrize("kind", [ReferenceKind.RULE, ReferenceKind.PASSAGE, ReferenceKind.MEMORY])
def test_only_the_evidence_of_the_finding_supports_a_verdict(kind):
    seen = state(**WHOLE)
    seen.references["X1"] = EVIDENCE.model_copy(update={"kind": kind, "id": "2", **WHOLE})
    for verdict in (Verdict.TRUE_POSITIVE, Verdict.FALSE_POSITIVE):
        assert problem_of(concluded(verdict, "E1", "X1"), seen) is Problem.NOT_EVIDENCE


def test_each_category_has_its_skill_and_its_rules():
    skills = {skill.name for skill in get_registry().list_skills()}
    assert {*AGENT.skills} == {*Category}
    assert {*AGENT.skills.values()} <= skills
    supported = {10038: "SECURITY_HEADERS", 10010: "COOKIES", 10036: "INFORMATION_DISCLOSURE"}
    supported |= {10040: "MIXED_CONTENT", 10098: "CORS", 40018: "SQL_INJECTION"}
    supported |= {40012: "CROSS_SITE_SCRIPTING", 10202: "BROKEN_ACCESS_CONTROL"}
    supported |= {40046: "SERVER_SIDE_REQUEST_FORGERY"}
    assert {rule: category_of(rule) for rule in supported} == supported
    # Remote file inclusion, command injection, and an unknown rule.
    assert [category_of(rule) for rule in (7, 90020, 999)] == [None] * 3


def test_the_agent_only_reads():
    tools = [tool for tool in REGISTRY.list_tools() if tool.name in AGENT.tools]
    assert len(tools) == len(AGENT.tools)
    assert {tool.permission for tool in tools} == AGENT.permissions
    assert FINDING_VALIDATION.documents == frozenset()
    # Not the list of the findings: it works on one.
    assert "finding.list" not in AGENT.tools


def test_its_limits_leave_it_the_time_to_stop_by_itself():
    # Three steps for each decision, then the first and the last.
    assert AGENT.limits.steps > 3 * AGENT.max_iterations + 2
    assert AGENT.limits.llm_calls >= AGENT.max_iterations
    assert AGENT.limits.seconds > AGENT.max_seconds
    assert AGENT.max_refusals < AGENT.max_iterations


def test_it_does_not_run_in_production(settings):
    production = settings.model_copy(update={"app_env": Environment.PRODUCTION})
    assert production.is_production
    assert find_workflow("FINDING_VALIDATION", settings) is FINDING_VALIDATION
    assert find_workflow("FINDING_VALIDATION", production) is None


async def test_the_instructions_are_short_and_hold_no_data():
    told = task(state(**WHOLE))
    assert await count_tokens(None, told) < 750
    assert FINDING not in told
    assert "E1" in told
    for word in ("tool", "http", "SHELL"):
        assert word not in told


def test_every_code_has_its_words():
    assert {*_WHY} == {*Problem}
    assert {*STOPPED} == {*Termination} - {Termination.CONCLUDED, Termination.ESCALATED}


def offers(seen: ValidationState) -> dict[str, list[str]]:
    """What a provider lets the model write, by field."""

    def choices(schema: object) -> list[str]:
        if not isinstance(schema, dict):
            return []
        inner = [schema.get("items"), *schema.get("anyOf", [])]
        return schema.get("enum") or [one for each in inner for one in choices(each)]

    fields = answer_for(seen).model_json_schema()["properties"]
    assert [*fields] == [*Decision.model_fields]
    assert all("description" in fields[name] for name in ("source", "supporting", "knowledge"))
    return {name: found for name, schema in fields.items() if (found := choices(schema))}


def test_the_format_only_offers_what_exists():
    seen = state(has_exchange=True)
    seen.consulted.clear()
    seen.references["R1"] = Reference(kind=ReferenceKind.RULE, id="2")
    seen.references["M1"] = Reference(kind=ReferenceKind.MEMORY, id="3")
    seen.consulted.extend(
        Consultation(source=source) for source in (Source.EVIDENCE, Source.RULE, Source.HISTORY)
    )
    assert offers(seen) == {
        "decision": ["CONTINUE"],
        "source": ["OCCURRENCES", "KNOWLEDGE", "EXCHANGE of E1"],
        # An exchange is stored, and was not read.
        "verdict": ["INCONCLUSIVE"],
        "supporting": ["E1"],
        "contradicting": ["E1"],
        "knowledge": ["R1"],
    }
    seen.consulted.append(Consultation(source=Source.EXCHANGE, reference="E1"))
    assert "decision" not in offers(seen)
    seen.iteration = AGENT.max_iterations - 1
    assert offers(seen)["decision"] == ["COMPLETE", "ESCALATE"]
    assert "source" not in offers(seen)
    assert set(offers(ValidationState(finding_id=FINDING))) == {"decision", "source", "verdict"}


@pytest.mark.parametrize(
    ("seen", "offered"),
    [
        # A quote shows what is there, and never what is absent.
        (state(absence=True), ["INCONCLUSIVE"]),
        (state(absence=True, **WHOLE), [*Verdict]),
        # A false positive is not proven here: the code refuses it, and the model does not have to
        # write the opposite of what it thinks.
        (state(), [*Verdict]),
        (state(has_exchange=True, exchange_read=True), [*Verdict]),
    ],
)
def test_the_format_offers_a_verdict_when_the_evidence_can_prove_one(seen, offered):
    assert offers(seen)["verdict"] == offered
    for seen.refused in (
        Problem.FALSE_POSITIVE_UNPROVEN,
        Problem.NO_ROOM,
        Problem.ATTACK_UNPROVEN,
        # It said that it does not know: only the question is asked for.
        Problem.NO_OPEN_QUESTION,
    ):
        assert offers(seen)["verdict"] == ["INCONCLUSIVE"]


def test_a_wrong_choice_of_words_can_be_corrected():
    seen = state(**WHOLE)
    seen.refused = Problem.NOT_THE_ANSWER
    assert offers(seen)["verdict"] == [*Verdict]


def test_an_excerpt_that_is_missing_is_asked_for():
    seen = state(**WHOLE)
    schema = answer_for(seen).model_json_schema()["properties"]["excerpts"]
    assert (schema.get("minItems"), schema["maxItems"]) == (None, 3)
    seen.refused = Problem.NO_EXCERPT
    assert answer_for(seen).model_json_schema()["properties"]["excerpts"]["minItems"] == 1


def test_an_answer_that_had_no_room_is_not_asked_for_again():
    """Otherwise the model repeats its decision until the run is stopped."""
    seen = state(absence=True, **WHOLE)
    seen.left_out = ["EXCHANGE of E1"]
    assert offers(seen)["verdict"] == ["INCONCLUSIVE"]
    assert answer_for(seen).model_json_schema()["properties"]["open_questions"]["minItems"] == 1


def test_what_can_still_be_read():
    seen = state(has_exchange=True)
    seen.consulted.pop()
    assert Consultation(source=Source.EXCHANGE, reference="E1") in unread(seen)
    assert Consultation(source=Source.EVIDENCE) not in unread(seen)
    assert all(one.source is not Source.EXCHANGE for one in unread(state()))
