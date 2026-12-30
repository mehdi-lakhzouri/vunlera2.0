"""The verdict, its words and the evidence have to say the same thing."""

import pytest

from tests.integration.validation.conftest import (
    NO_SNIFF,
    POWERED_BY,
    SQL_INJECTION,
    conclude,
    escalate,
    read,
    situation,
)

XSS, LISTING, REDIRECT, SSRF = 40012, 10033, 20019, 40046
DATABASE_ERROR = "You have an error in your SQL syntax"
READ = (read("EVIDENCE"), read("EXCHANGE", "E1"))


def confirmed(*excerpts: str, **fields: object):
    said = {"assessment": "The answer shows the weakness."} | fields
    return conclude("TRUE_POSITIVE", "E1", excerpts=[*excerpts], **said)


# The words


@pytest.mark.parametrize(
    ("wrong", "told"),
    [
        (confirmed(), "`excerpts` is empty"),
        (confirmed("X-Powered-By: PHP/9.9"), "is not in the evidence"),
        (confirmed("PHP/8.1", assessment="The version is 9.9.1."), "in nothing that you read"),
        (confirmed("PHP/8.1", assessment="It gives X-Debug-Token."), "in nothing that you read"),
        (confirmed("PHP/8.1", assessment="This is a FALSE_POSITIVE."), "names another verdict"),
        (confirmed("PHP/8.1", assessment="The answer of E4 shows it."), "does not exist"),
    ],
)
async def test_words_that_do_not_come_from_the_evidence_are_refused(
    recorded, plays, validate, analyses, stub, wrong, told
):
    finding = await recorded(POWERED_BY, "X-Powered-By: PHP/8.1", evidence="X-Powered-By: PHP/8.1")
    plays(*READ, wrong, confirmed("PHP/8.1"))
    run = await validate(finding)
    assert told in situation(stub.requests[3])
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["excerpts"] == ["PHP/8.1"]
    assert analysis["reviewStatus"] == "NOT_REQUIRED"


async def test_a_model_that_keeps_a_wrong_detail_is_followed_and_a_person_is_told(
    recorded, plays, validate, analyses
):
    finding = await recorded(POWERED_BY, "X-Powered-By: PHP/8.1", evidence="X-Powered-By: PHP/8.1")
    plays(*READ, confirmed("PHP/8.1", assessment="The version is 9.9.1, in the header."))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["limitations"] == ["UNSEEN_DETAIL"]
    assert analysis["reviewStatus"] == "PENDING"


async def test_a_model_that_changes_its_mind_is_read_by_a_person(
    recorded, plays, validate, analyses
):
    """A refusal explains what is wrong. It may also push to another verdict."""
    finding = await recorded(POWERED_BY, "X-Powered-By: PHP/8.1", evidence="X-Powered-By: PHP/8.1")
    silent = conclude("INCONCLUSIVE", open_questions=[])
    plays(*READ, silent, read("RULE"), confirmed("PHP/8.1"))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"


async def test_the_words_tell_which_evidence_is_cited(recorded, plays, validate, analyses):
    finding = await recorded(POWERED_BY, "X-Powered-By: PHP/8.1", evidence="X-Powered-By: PHP/8.1")
    plays(*READ, confirmed("PHP/8.1") | {"supporting": []})
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert [one["reference"] for one in analysis["supporting"]] == ["E1"]
    assert analysis["reviewStatus"] == "NOT_REQUIRED"


async def test_a_secret_is_not_copied(recorded, plays, validate, analyses):
    finding = await recorded(
        POWERED_BY, "X-Powered-By: PHP/8.1", **{"response-body": "PHP/8.1 api_key=abcdef0123456789"}
    )
    plays(*READ, confirmed("PHP/8.1 api_key=abcdef0123456789", "PHP/8.1"), confirmed("PHP/8.1"))
    await validate(finding)
    [analysis] = await analyses(finding)
    assert "abcdef0123456789" not in str(analysis)


async def test_a_header_that_is_hidden_does_not_take_the_next_sentence(
    recorded, plays, validate, analyses
):
    finding = await recorded(NO_SNIFF, "Server: x")
    said = "It gives Set-Cookie: sid=abcdef0123456789; Path=/a. The other header is not there."
    plays(*READ, conclude("TRUE_POSITIVE", "E1", assessment=said))
    await validate(finding)
    [analysis] = await analyses(finding)
    assert "abcdef0123456789" not in analysis["justification"]
    assert analysis["justification"].endswith("The other header is not there.")


async def test_a_header_that_the_code_did_not_see_needs_no_copy(
    recorded, plays, validate, analyses, stub
):
    """A small model copies something all the same. It is not shown, and the verdict stays."""
    finding = await recorded(NO_SNIFF, "Server: x")
    plays(*READ, confirmed("X-Content-Type-Options: missing"))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    assert len(stub.requests) == 3
    [analysis] = await analyses(finding)
    assert analysis["excerpts"] == []


# Contradictory evidence


async def test_the_stored_headers_are_worth_more_than_the_model(
    recorded, plays, validate, analyses, stub
):
    """The model says that the header is absent, and it is there."""
    finding = await recorded(NO_SNIFF, "X-Content-Type-Options: nosniff")
    absent = conclude("TRUE_POSITIVE", "E1")
    present = conclude(
        "FALSE_POSITIVE",
        "E1",
        assessment="The header is in the answer.",
        excerpts=["X-Content-Type-Options: nosniff"],
    )
    plays(*READ, absent, present)
    run = await validate(finding)
    assert "say the opposite" in situation(stub.requests[3])
    assert run["result"]["verdict"] == "FALSE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"


@pytest.mark.parametrize("cites_both", [False, True])
async def test_a_page_that_disagrees_is_told_whatever_the_model_says_of_it(
    recorded, plays, validate, analyses, cites_both
):
    finding = await recorded(NO_SNIFF, "Server: old", "X-Content-Type-Options: nosniff")
    names = {}

    def second(request):
        """Which one is it? The most recent alert comes first."""
        told = request["messages"][1]["content"]
        after = told.split("evidence.exchange")[1:]
        names["without"] = "E1" if "nosniff" not in after[0] else "E2"
        return conclude("TRUE_POSITIVE", *(["E1", "E2"] if cites_both else [names["without"]]))

    plays(*READ, read("EXCHANGE", "E2"), second)
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert [one["reference"] for one in analysis["supporting"]] == [names["without"]]
    [other] = analysis["contradicting"]
    assert {other["reference"], names["without"]} == {"E1", "E2"}
    # Two answers disagree: it is no longer a sure thing.
    assert analysis["reviewStatus"] == "PENDING"


# Missing evidence


@pytest.mark.parametrize("rule", [NO_SNIFF, POWERED_BY, SQL_INJECTION, XSS, LISTING, SSRF])
async def test_a_finding_without_evidence_is_never_a_false_positive(
    seen, plays, validate, analyses, rule
):
    """Whatever the family, and whatever the model says until the end."""
    finding = await seen(plugin_id=rule)
    refuted = conclude("FALSE_POSITIVE", "E1", assessment="There is nothing.", excerpts=["nothing"])
    plays(read("EVIDENCE"), refuted)
    run = await validate(finding)
    assert run["result"] == {
        "findingId": finding,
        "verdict": "INCONCLUSIVE",
        "termination": "INVALID_DECISIONS",
    }
    [analysis] = await analyses(finding)
    assert "NO_STORED_EXCHANGE" in analysis["limitations"]
    assert analysis["reviewStatus"] == "PENDING"


# Attacks


async def test_an_error_of_the_database_confirms_an_injection(
    recorded, plays, validate, analyses, stub
):
    finding = await recorded(
        SQL_INJECTION,
        "Server: x",
        evidence=DATABASE_ERROR,
        **{"response-body": f"<p>{DATABASE_ERROR} near ''</p>"},
    )
    plays(*READ, confirmed(DATABASE_ERROR))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    assert len(stub.requests) == 3
    [analysis] = await analyses(finding)
    assert (analysis["category"], analysis["excerpts"]) == ("SQL_INJECTION", [DATABASE_ERROR])
    assert analysis["versions"]["skill"]["name"] == "sql-injection-review"
    # Always, for what comes from an attack.
    assert analysis["reviewStatus"] == "PENDING"


async def test_what_was_sent_measured_or_a_status_confirms_nothing(
    recorded, plays, validate, analyses, stub
):
    """A blind injection: the scanner compared, or measured, and quoted nothing."""
    finding = await recorded(
        SQL_INJECTION,
        "Server: x",
        otherinfo="The query time is 15,009 milliseconds.",
        **{"response-body": "<p>Three results</p>"},
    )
    for_a_person = conclude("INCONCLUSIVE", assessment="One answer does not show a delay.")
    plays(
        *READ,
        confirmed("The query time is 15,009 milliseconds"),
        confirmed("HTTP/1.1 200 OK"),
        for_a_person,
    )
    run = await validate(finding)
    for request in stub.requests[3:]:
        assert "is not what the application answered" in situation(request)
        offered = request["response_format"]["json_schema"]["schema"]["properties"]["verdict"]
        assert offered["anyOf"][0]["enum"] == ["INCONCLUSIVE"]
    assert (run["result"]["verdict"], run["result"]["termination"]) == ("INCONCLUSIVE", "CONCLUDED")
    [analysis] = await analyses(finding)
    assert analysis["limitations"] == ["NOTHING_QUOTED"]


async def test_the_right_words_are_asked_for_when_there_are_some(
    recorded, plays, validate, analyses, stub
):
    finding = await recorded(
        SQL_INJECTION,
        "Server: x",
        evidence=DATABASE_ERROR,
        otherinfo="The scanner says that it worked.",
        **{"response-body": f"<p>{DATABASE_ERROR} near ''</p>"},
    )
    as_in_json = f"\\u003cp\\u003e{DATABASE_ERROR}"
    plays(*READ, confirmed("The scanner says that it worked"), confirmed(as_in_json))
    run = await validate(finding)
    assert "Copy the words of the stored answer" in situation(stub.requests[3])
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["excerpts"] == [f"<p>{DATABASE_ERROR}"]


async def test_a_quote_is_enough_when_no_answer_is_stored(seen, plays, validate, analyses):
    """Its name is enough: the words come from the evidence, not from the model."""
    finding = await seen(plugin_id=XSS, evidence="</p><b>Marker", attack="</p><b>Marker")
    plays(read("EVIDENCE"), confirmed("E1"))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["excerpts"] == ["</p><b>Marker"]
    assert analysis["reviewStatus"] == "PENDING"


async def test_a_value_that_comes_back_encoded_refutes_a_reflection(
    recorded, plays, validate, analyses
):
    finding = await recorded(
        XSS,
        "Content-Type: text/html",
        evidence="&lt;b&gt;marker",
        **{"response-body": "<p>Results for &lt;b&gt;marker</p>"},
    )
    encoded = conclude(
        "FALSE_POSITIVE",
        "E1",
        assessment="The page writes the value as text.",
        excerpts=["Results for &lt;b&gt;marker"],
    )
    plays(*READ, encoded)
    run = await validate(finding)
    assert run["result"]["verdict"] == "FALSE_POSITIVE"
    [analysis] = await analyses(finding)
    assert analysis["reviewStatus"] == "PENDING"
    assert "QUOTE_IN_ANSWER" in analysis["limitations"]


@pytest.mark.parametrize(
    ("rule", "category", "message", "copied"),
    [
        (LISTING, "BROKEN_ACCESS_CONTROL", {"response-body": "<h1>Index of /files</h1>"}, None),
        (
            REDIRECT,
            "BROKEN_ACCESS_CONTROL",
            {
                "response-header": "HTTP/1.1 302 Found\r\nLocation: https://other.example.org\r\n\r\n"
            },
            "Location: https://other.example.org",
        ),
        (
            SSRF,
            "SERVER_SIDE_REQUEST_FORGERY",
            {"response-body": "<p>remote-marker-1234</p>"},
            "remote-marker-1234",
        ),
    ],
)
async def test_each_family_is_confirmed_by_what_the_application_answered(
    recorded, plays, validate, analyses, rule, category, message, copied
):
    copied = copied or "Index of /files"
    finding = await recorded(rule, "Server: x", evidence=copied, **message)
    plays(*READ, confirmed(copied))
    run = await validate(finding)
    assert run["result"]["verdict"] == "TRUE_POSITIVE"
    [analysis] = await analyses(finding)
    assert (analysis["category"], analysis["excerpts"]) == (category, [copied])
    assert analysis["reviewStatus"] == "PENDING"


async def test_what_only_a_person_knows_is_asked(recorded, plays, validate, analyses):
    """A rule that compares two users: the application alone does not say who may open the page."""
    finding = await recorded(10102, "Server: x", **{"response-body": "<h1>Orders</h1>"})
    asks = escalate(
        assessment="The page was given to another user.",
        open_questions=["Who may open the page of the orders."],
    )
    plays(*READ, asks)
    run = await validate(finding)
    assert run["status"] == "WAITING_FOR_REVIEW"
    [analysis] = await analyses(finding)
    assert analysis["openQuestions"] == ["Who may open the page of the orders."]
