"""The loop: the model steers it, and the code bounds it."""

import json
from dataclasses import replace

import pytest

from app.modules.tools.catalog import FINDING_RULE
from app.modules.validation import agent as module
from app.modules.validation import prompts
from tests.integration.ai.conftest import created
from tests.integration.validation.conftest import (
    NO_SNIFF,
    POWERED_BY,
    TIMESTAMP,
    UNSUPPORTED,
    conclude,
    decision,
    escalate,
    read,
    situation,
)


def _read_by(steps) -> list[str]:
    return [step["source"].split()[0] for step in steps if step["source"]]


@pytest.fixture
def bounded(monkeypatch):
    """The definition of the agent, with other limits."""

    def change(**limits) -> None:
        changed = replace(module.AGENT, **limits)
        for used_by in (module, prompts):
            monkeypatch.setattr(used_by, "AGENT", changed)

    return change


@pytest.mark.parametrize(
    "steps",
    [
        [read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1")],
        [
            read("RULE"),
            read("OCCURRENCES"),
            read("EVIDENCE"),
            read("HISTORY"),
            read("EXCHANGE", "E1"),
            conclude("TRUE_POSITIVE", "E1", knowledge=["R1"]),
        ],
    ],
)
async def test_the_model_chooses_what_to_read_and_when_to_stop(
    recorded, plays, validate, analyses, traces, stub, steps
):
    finding = await recorded(NO_SNIFF, "Content-Type: text/html")
    plays(*steps)
    run = await validate(finding)
    assert run["status"] == "COMPLETED"
    assert run["result"] == {
        "findingId": finding,
        "verdict": "TRUE_POSITIVE",
        "termination": "CONCLUDED",
    }
    assert len(stub.requests) == len(steps)
    [trace] = await traces(run["id"])
    done = [s["details"] for s in trace["spans"] if s["kind"] == "STEP" and s["name"] == "decide"]
    assert [one["iteration"] for one in done] == [*range(1, len(steps) + 1)]
    assert [one["source"] for one in done if one.get("source")] == _read_by(steps)
    assert done[-1]["termination"] == "CONCLUDED"
    assert done[-1]["verdict"] == "TRUE_POSITIVE"
    assert done[-1]["tokens"] == 1_500 * len(steps)

    [analysis] = await analyses(finding)
    assert (analysis["proposedVerdict"], analysis["reviewStatus"]) == (
        "TRUE_POSITIVE",
        "NOT_REQUIRED",
    )
    assert analysis["category"] == "SECURITY_HEADERS"
    assert [one["exchangeRead"] for one in analysis["supporting"]] == [True]
    assert [one["kind"] for one in analysis["knowledge"]] == (["RULE"] if len(steps) > 3 else [])
    versions = analysis["versions"]
    assert versions["models"] == ["OPENAI/gpt-4.1"]
    assert versions["skill"]["name"] == "security-headers-review"


async def test_each_request_only_holds_what_was_read(recorded, plays, validate, stub):
    finding = await recorded(NO_SNIFF, "X-Marker: only-in-the-exchange")
    steps = (read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1"))
    plays(*steps)
    await validate(finding)
    first, second, third = stub.requests
    assert "Already asked for: nothing" in situation(first)
    assert "EXCHANGE" not in situation(first)
    assert "Not read yet: OCCURRENCES, RULE, KNOWLEDGE, HISTORY, EXCHANGE of E1" in (
        situation(second)
    )
    assert "References that exist: E1" in situation(second)
    assert "only-in-the-exchange" not in str(second)
    assert "only-in-the-exchange" in third["messages"][1]["content"]
    for request in stub.requests:
        assert [message["role"] for message in request["messages"]] == ["system", "user"]
        # Neither its own answers nor an identifier.
        assert "A thought" not in str(request["messages"])
        assert finding not in str(request["messages"])


async def test_it_may_stop_as_soon_as_it_saw_the_evidence(seen, plays, validate, analyses, stub):
    finding = await seen(plugin_id=NO_SNIFF)
    plays(read("EVIDENCE"), conclude("INCONCLUSIVE"))
    run = await validate(finding)
    assert run["result"]["verdict"] == "INCONCLUSIVE"
    assert len(stub.requests) == 2
    [analysis] = await analyses(finding)
    assert analysis["openQuestions"] == ["The answer of the server."]
    assert analysis["reviewStatus"] == "PENDING"


async def test_an_unsupported_finding_asks_no_model(seen, plays, validate, analyses, stub):
    finding = await seen(plugin_id=UNSUPPORTED)
    plays(conclude("TRUE_POSITIVE"))
    run = await validate(finding)
    assert run["result"]["termination"] == "UNSUPPORTED_CATEGORY"
    assert stub.requests == []
    [analysis] = await analyses(finding)
    assert (analysis["category"], analysis["proposedVerdict"]) == (None, "INCONCLUSIVE")
    assert "does not support" in analysis["justification"]
    assert (analysis["versions"]["skill"], analysis["versions"]["models"]) == (None, [])


@pytest.mark.parametrize(
    ("wrong", "told"),
    [
        (read("EVIDENCE"), "this was already read"),
        (read("EXCHANGE", "E1"), "needs a source, exactly"),
        (read("EXCHANGE", "E9"), "needs a source, exactly"),
        (read("EXCHANGE"), "needs a source, exactly"),
        (decision("CONTINUE"), "needs a source, exactly"),
        (read("SHELL"), "needs a source, exactly"),
        (decision("CONTINUE", source="RULE", url="http://x"), "the expected format"),
        ("I think that it is fine.", "the expected format"),
        (conclude("TRUE_POSITIVE", "E7"), "a reference that does not exist"),
        (conclude("TRUE_POSITIVE", "E1", knowledge=["K1"]), "a reference that does not exist"),
        (conclude("TRUE_POSITIVE"), "holds no evidence that can be used"),
        # The scanner cannot quote what is absent, and no answer is stored.
        (conclude("TRUE_POSITIVE", "E1"), "only an exchange whose headers are whole"),
        (conclude("FALSE_POSITIVE", "E1"), "a false positive needs an exchange"),
        (conclude("INCONCLUSIVE", open_questions=[" "]), "what is not known"),
        (conclude("TRUE_POSITIVE", "E1", contradicting=["E1"]), "cannot support"),
        (escalate(open_questions=[]), "what is not known"),
        (escalate(assessment=" "), "in full sentences"),
        (decision("COMPLETE"), "COMPLETE needs a verdict"),
    ],
)
async def test_a_refused_decision_is_explained_and_followed_by_nothing(
    seen, plays, validate, analyses, traces, stub, wrong, told
):
    finding = await seen(plugin_id=NO_SNIFF, evidence="x-content-type-options")
    plays(read("EVIDENCE"), wrong, conclude("INCONCLUSIVE"))
    run = await validate(finding)
    assert "Your last decision was refused" not in situation(stub.requests[1])
    assert told in situation(stub.requests[2])
    assert run["result"]["verdict"] == "INCONCLUSIVE"
    [trace] = await traces(run["id"])
    tools = [span["name"] for span in trace["spans"] if span["kind"] == "TOOL"]
    assert tools == ["finding.get", "evidence.alerts"]
    steps = [s["details"] for s in trace["spans"] if s["name"] == "decide"]
    assert [bool(step.get("refused")) for step in steps] == [False, True, False]


async def test_three_refused_decisions_end_the_run(seen, plays, validate, analyses, stub):
    finding = await seen(plugin_id=NO_SNIFF)
    plays(conclude("FALSE_POSITIVE", "E1"))
    run = await validate(finding)
    assert run["status"] == "COMPLETED"
    assert run["result"]["termination"] == "INVALID_DECISIONS"
    assert run["result"]["verdict"] == "INCONCLUSIVE"
    assert len(stub.requests) == 3
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"
    assert analysis["supporting"] == []


@pytest.mark.parametrize(
    ("changed", "termination", "requests"),
    [
        ({"max_iterations": 2}, "ITERATION_LIMIT", 2),
        ({"max_tokens": 1_500}, "TOKEN_LIMIT", 1),
        ({"max_seconds": 0}, "TIME_LIMIT", 1),
    ],
)
async def test_a_budget_ends_the_run_whatever_the_model_says(
    seen, plays, validate, analyses, bounded, stub, changed, termination, requests
):
    bounded(**changed)
    finding = await seen(plugin_id=NO_SNIFF)
    sources = iter(["EVIDENCE", "RULE", "OCCURRENCES", "HISTORY"])
    plays(lambda _request: read(next(sources)) | {"open_questions": ["The headers of the answer."]})
    run = await validate(finding)
    assert run["status"] == "COMPLETED"
    assert run["result"] == {
        "findingId": finding,
        "verdict": "INCONCLUSIVE",
        "termination": termination,
    }
    assert len(stub.requests) == requests
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"
    assert analysis["openQuestions"] == ["The headers of the answer."]


async def test_the_last_decision_is_announced(seen, plays, validate, bounded, stub):
    bounded(max_iterations=2)
    plays(read("EVIDENCE"), conclude("INCONCLUSIVE"))
    run = await validate(await seen(plugin_id=NO_SNIFF))
    assert "last one" not in situation(stub.requests[0])
    assert "This is the last one" in situation(stub.requests[1])
    assert run["result"]["termination"] == "CONCLUDED"


async def test_a_reason_without_its_question_is_not_lost_at_the_end(
    seen, plays, validate, analyses, bounded, stub
):
    bounded(max_iterations=3)
    plays(
        read("EVIDENCE"),
        conclude("INCONCLUSIVE", assessment="No answer is stored.", open_questions=["None"]),
    )
    finding = await seen(plugin_id=NO_SNIFF)
    run = await validate(finding)
    assert "say in `open_questions` what is not known" in situation(stub.requests[2])
    assert run["result"]["termination"] == "CONCLUDED"
    [analysis] = await analyses(finding)
    assert analysis["justification"] == "No answer is stored."
    assert (analysis["proposedVerdict"], analysis["reviewStatus"]) == ("INCONCLUSIVE", "PENDING")


async def test_the_limit_of_calls_counts_the_retries(
    seen, plays, validate, bounded, monkeypatch, stub
):
    limits = replace(module.AGENT.limits, llm_calls=2)
    bounded(limits=limits, max_refusals=9)
    monkeypatch.setattr(
        "app.modules.agent_harness.workflows._WORKFLOWS",
        {"FINDING_VALIDATION": replace(module.FINDING_VALIDATION, limits=limits)},
    )
    plays("Not a decision.")
    run = await validate(await seen(plugin_id=NO_SNIFF))
    assert run["result"]["termination"] == "MODEL_CALL_LIMIT"
    assert len(stub.requests) == 2


async def test_the_limit_of_tools_ends_the_run(seen, plays, validate, limits, stub):
    limits(agent_max_tool_calls=2)
    plays(read("EVIDENCE"), read("RULE"), conclude("INCONCLUSIVE"))
    run = await validate(await seen(plugin_id=NO_SNIFF))
    assert run["result"]["termination"] == "TOOL_CALL_LIMIT"
    assert len(stub.requests) == 2


async def test_a_source_that_fails_is_told_and_proves_nothing(
    seen, plays, validate, analyses, monkeypatch, stub
):
    monkeypatch.setitem(FINDING_RULE.__dict__, "max_output_bytes", 1)
    plays(read("RULE"), conclude("INCONCLUSIVE"))
    finding = await seen(plugin_id=NO_SNIFF)
    await validate(finding)
    assert "says nothing about the finding: RULE" in situation(stub.requests[1])
    [analysis] = await analyses(finding)
    assert "SOURCE_UNAVAILABLE" in analysis["limitations"]


async def test_a_quote_is_enough_for_what_is_there(seen, plays, validate, analyses):
    """Not for what is absent. The reader is told that no answer is stored."""
    finding = await seen(plugin_id=POWERED_BY, evidence="X-Powered-By: PHP/8.1")
    shown = conclude(
        "TRUE_POSITIVE", "E1", assessment="It gives its version.", excerpts=["PHP/8.1"]
    )
    plays(read("EVIDENCE"), shown)
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["excerpts"] == ["PHP/8.1"]
    assert [one["exchangeRead"] for one in analysis["supporting"]] == [False]
    assert analysis["limitations"] == ["NO_STORED_EXCHANGE"]


async def test_a_false_positive_needs_the_answer_and_a_person(
    recorded, plays, validate, analyses, stub
):
    finding = await recorded(NO_SNIFF, "X-Content-Type-Options: nosniff")
    proven = conclude(
        "FALSE_POSITIVE",
        "E1",
        assessment="The answer has the header.",
        excerpts=["X-Content-Type-Options: nosniff"],
    )
    plays(proven, read("EVIDENCE"), proven, read("EXCHANGE", "E1"), proven)
    run = await validate(finding)
    for early in (1, 3):
        assert "No verdict comes before" in situation(stub.requests[early])
    assert run["result"]["verdict"] == "FALSE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"


async def test_a_false_positive_about_something_that_is_there_warns_its_reader(
    recorded, plays, validate, analyses, stub
):
    """It may be right, such as the number of a link that looks like a date."""
    finding = await recorded(
        TIMESTAMP, "Server: x", evidence="1700000001", **{"response-body": "?id=1700000001"}
    )
    proven = conclude(
        "FALSE_POSITIVE",
        "E1",
        assessment="It is the number of a link.",
        excerpts=["?id=1700000001"],
    )
    plays(read("EVIDENCE"), read("EXCHANGE", "E1"), proven)
    await validate(finding)
    # The exchange says what was quoted: the alert itself may have no room.
    exchange = stub.requests[2]["messages"][1]["content"].split("evidence.exchange")[1]
    assert '"quote": "1700000001"' in exchange
    assert '"quoteInResponse": true' in exchange
    [analysis] = await analyses(finding)
    assert analysis["limitations"] == ["QUOTE_IN_ANSWER"]
    assert analysis["reviewStatus"] == "PENDING"


async def test_the_room_is_kept_for_what_matters(recorded, plays, validate, stub):
    """A rule about the headers needs no page, and a text of the scanner is told once."""
    finding = await recorded(
        NO_SNIFF,
        "Server: one",
        "Server: two",
        **{"response-body": "The page", "request-body": "The form", "otherinfo": "Said twice."},
    )
    plays(read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1"))
    await validate(finding)
    told = stub.requests[2]["messages"][1]["content"]
    assert told.count("Said twice.") == 1
    assert "Server: one" in told
    assert "The page" not in told
    assert "The form" not in told


async def test_an_exchange_without_room_proves_nothing(
    recorded, plays, validate, analyses, call, agent, stub
):
    """The window of the model is too small: it decides, and says that it did not see it."""
    window = {"contextWindow": 3_200, "maxOutputTokens": 1_024}
    await created(call("PATCH", f"models/{agent['id']}", window))
    finding = await recorded(NO_SNIFF, *[f"X-Long: {'word ' * 700}{number}" for number in range(2)])
    blind = conclude("TRUE_POSITIVE", "E1")
    plays(read("EVIDENCE"), read("EXCHANGE", "E1"), blind, read("RULE"), conclude("INCONCLUSIVE"))
    run = await validate(finding)
    assert "for lack of room" in situation(stub.requests[3])
    for request in stub.requests[3:]:
        offered = request["response_format"]["json_schema"]["schema"]["properties"]["verdict"]
        assert offered["anyOf"][0]["enum"] == ["INCONCLUSIVE"]
    assert run["result"]["verdict"] == "INCONCLUSIVE"
    [analysis] = await analyses(finding)
    assert "CONTEXT_TOO_SMALL" in analysis["limitations"]


async def test_the_attributes_of_a_cookie_are_readable_and_its_value_is_not(
    recorded, plays, validate, stub
):
    finding = await recorded(10010, "Set-Cookie: token=abcdef123456; Path=/; Secure")
    plays(read("EVIDENCE"), read("EXCHANGE", "E1"), conclude("TRUE_POSITIVE", "E1"))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    told = json.dumps(stub.requests[2]["messages"])
    assert "Path=/; Secure" in told
    assert "abcdef123456" not in told
