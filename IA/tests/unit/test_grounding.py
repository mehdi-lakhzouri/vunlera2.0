"""Do the words of the model come from what it read, and do they show its verdict?"""

import pytest

from app.modules.context.contracts import Block, BlockKind, DataClassification
from app.modules.validation.enums import Category, Problem, ReferenceKind, Source, Verdict
from app.modules.validation.grounding import ground, is_a_status, tidied
from app.modules.validation.rules import against, category_of, is_absent, problem_of
from app.modules.validation.schemas import (
    Consultation,
    Decision,
    Grounds,
    Reference,
    ValidationState,
)

HEAD = "HTTP/1.1 500 Internal Server Error\r\nServer: nginx/1.18.0\r\nContent-Type: text/html\r\n"
PAGE = "<h1>Search</h1>\n<p>You have an error in your SQL syntax near ''</p>"


def _block(label: str, **content: object) -> Block:
    return Block(
        BlockKind.TOOL_RESULT, content, DataClassification.CONFIDENTIAL, "a.tool", label=label
    )


def alert(name: str = "E1", evidence: str | None = "SQL syntax", **more: object) -> Block:
    return _block(f"EVIDENCE of {name}", evidence=evidence, **more)


def exchange(name: str = "E1", body: str = PAGE, kind: str = "OBSERVED", quote: str = "") -> Block:
    item = {
        "kind": kind,
        "requestHead": "GET /search?q=value-that-was-sent HTTP/1.1",
        "statusCode": 500,
        "responseHead": HEAD,
        "responseBody": body,
        "responseHeadWhole": True,
    }
    return _block(f"EXCHANGE of {name}", quote=quote or None, items=[item])


def answered(assessment: str = "The page shows an error.", *excerpts: str, **more: object):
    return Decision.model_validate(
        {
            "assessment": assessment,
            "open_questions": [],
            "decision": "COMPLETE",
            "source": None,
            "verdict": "TRUE_POSITIVE",
            "excerpts": [*excerpts],
            "supporting": ["E1"],
            "contradicting": [],
            "knowledge": [],
        }
        | more
    )


def grounds(*excerpts: str, blocks: tuple[Block, ...] = (), left_out: tuple[str, ...] = ()):
    return ground(answered("It shows it.", *excerpts), blocks or (alert(), exchange()), left_out)


# Excerpts


@pytest.mark.parametrize(
    "copied",
    [
        "You have an error in your SQL syntax",
        # A model changes the case, joins two lines, cuts with dots, or copies the JSON.
        "you have an ERROR in your sql syntax...",
        "Search</h1> <p>You have an error",
        "\\u003cp\\u003eYou have an error",
        "Server: nginx/1.18.0",
    ],
)
def test_a_copied_text_is_found_again(copied):
    assert grounds(copied) == Grounds(given=True, in_answer=True)


@pytest.mark.parametrize("invented", ["You have a syntax error in SQL", "nginx/1.19.0", "SQL"])
def test_a_text_that_is_changed_invented_or_too_short_is_missing(invented):
    assert grounds(invented).missing
    # One right text does not save the others.
    assert grounds("You have an error in your SQL syntax", invented).missing


def test_nothing_is_not_a_text():
    assert grounds() == grounds(" ", "...") == Grounds()


def test_a_text_is_searched_in_the_cited_evidence_only():
    blocks = (
        alert(),
        exchange(),
        exchange("E2", body="Another page"),
        _block("RULE", solution="x y z t"),
    )
    assert grounds("Another page", blocks=blocks).missing
    assert grounds("x y z t", blocks=blocks).missing


def test_a_text_that_had_no_room_was_not_copied():
    copied = "You have an error in your SQL syntax"
    assert grounds(copied, left_out=("EXCHANGE of E1",)).missing
    assert not grounds(copied, left_out=("RULE",)).missing


@pytest.mark.parametrize(
    ("copied", "blocks", "expected"),
    [
        # What was sent is in the evidence, and is not an answer.
        ("value-that-was-sent", (), Grounds(given=True)),
        ("HTTP/1.1 500 Internal Server Error", (), Grounds(given=True)),
        ("SQL syntax", (alert(),), Grounds(given=True, in_quote=True)),
        # The page before the change does not show what the change did.
        ("an error in your SQL", (exchange(kind="ORIGINAL"),), Grounds(given=True)),
        ("time is 15,009 ms", (alert(details="The time is 15,009 ms."),), Grounds(given=True)),
    ],
)
def test_who_wrote_a_text_is_known(copied, blocks, expected):
    assert grounds(copied, blocks=blocks) == expected


def test_the_code_copies_a_quote_better_than_the_model():
    seen = (alert(evidence="</p><b>Marker"), alert("E2", evidence="Another"), exchange())

    def copied(*excerpts, left_out=(), **more):
        return tidied(answered("It shows it.", *excerpts, **more), seen, left_out).excerpts

    assert copied("E1", "as it is") == ["</p><b>Marker", "as it is"]
    # It closed the tags by itself, or added spaces.
    assert copied("<p><b>Marker</>", "< /p > <b> marker") == ["</p><b>Marker"] * 2
    # Another value, or what was sent, is not a copy.
    for other in ("</p><b>Marker2", "%3C/p%3E%3Cb%3EMarker"):
        assert copied(other) == [other]
    # Only what it cites, and what it had in front of it. The name is then found nowhere.
    assert copied("E2") == ["E2"]
    assert copied("E1", left_out=("EVIDENCE of E1",)) == ["E1"]
    assert ground(answered("It shows it.", "E2"), seen, ()).missing
    # A scanner that measured something quoted nothing.
    assert tidied(answered("So.", "E1"), (alert(evidence=None),), ()).excerpts == ["E1"]


@pytest.mark.parametrize(
    ("excerpts", "contradicting", "cited"),
    [
        (["an error in your SQL"], [], ["E1"]),
        # Both hold the first text, and one of them the second.
        (["Search"], [], ["E1", "E2"]),
        (["Search", "Three results"], [], ["E2"]),
        (["E2"], [], ["E2"]),
        (["an error in your SQL"], ["E1"], []),
        (["Nobody wrote this"], [], []),
        ([], [], []),
    ],
)
def test_the_evidence_that_holds_the_words_is_the_one_that_is_cited(excerpts, contradicting, cited):
    other = exchange("E2", body="<h1>Search</h1><p>Three results</p>")
    seen = (alert(), exchange(), alert("E2", evidence="results"), other)
    forgot = answered("It shows it.", *excerpts, supporting=[], contradicting=contradicting)
    assert tidied(forgot, seen, ()).supporting == cited


@pytest.mark.parametrize(
    ("verdict", "copied", "cited", "expected"),
    [
        ("FALSE_POSITIVE", "an error in your SQL", {}, (["E1"], [])),
        # It must hold the words, whatever the model says of it.
        ("FALSE_POSITIVE", "Nobody wrote this", {}, ([], ["E1"])),
        ("TRUE_POSITIVE", "an error in your SQL", {}, ([], ["E1"])),
        ("FALSE_POSITIVE", "results", {"supporting": ["E2"]}, (["E2"], ["E1"])),
    ],
)
def test_what_contradicts_the_finding_supports_a_false_positive(verdict, copied, cited, expected):
    seen = (alert(), exchange(), alert("E2", evidence="results"))
    cited = {"supporting": [], "contradicting": ["E1"]} | cited
    kept = tidied(answered("It is an example.", copied, verdict=verdict, **cited), seen, ())
    assert (kept.supporting, kept.contradicting) == expected


def test_what_the_model_cites_is_left_as_it_is():
    assert tidied(answered("It shows it.", "E1"), (alert(), alert("E2")), ()).supporting == ["E1"]


def attacked(attack: str, before: str, after: str) -> tuple[Block, ...]:
    """The answer to an attack, and the one to the request that it started from."""
    answers = exchange(body=after), exchange(body=before, kind="ORIGINAL")
    return alert(evidence=None, attack=attack), *answers


@pytest.mark.parametrize(
    ("after", "copied", "echo"),
    [
        # The page writes what it was sent, as it did before.
        ("<script src='x AND 1=1 -- '>", "<script src='x AND 1=1 -- '>", True),
        ("<p>x AND 1=1 -- </p>", "x AND 1=1 --", True),
        # The words around it were not there.
        ("SQL error near 'x AND 1=1 -- '", "SQL error near 'x AND 1=1 -- '", False),
        ("<script src='x AND 1=1 -- '> 42 rows", "42 rows", False),
    ],
)
def test_a_page_that_repeats_the_attack_proves_nothing(after, copied, echo):
    blocks = attacked("x AND 1=1 -- ", "<script src='x'>", after)
    found = grounds(copied, blocks=blocks)
    assert (found.in_answer, found.echo) == (True, echo)


def test_an_attack_that_the_page_escapes_is_an_echo_too():
    blocks = attacked("x' OR 'a", "<p>x</p>", "<p>x&#x27; OR &#x27;a</p>")
    assert grounds("<p>x&#x27; OR &#x27;a</p>", blocks=blocks).echo


def test_without_the_first_answer_nobody_knows_that_it_is_an_echo():
    blocks = (alert(evidence=None, attack="x AND 1=1"), exchange(body="<b>x AND 1=1</b>"))
    assert not grounds("<b>x AND 1=1</b>", blocks=blocks).echo


@pytest.mark.parametrize(
    ("copied", "missing"),
    [
        ("<h1>Search</h1> ... in your SQL syntax", False),
        ("<h1>Search</h1> … in another SQL syntax", True),
        ("<h1>Search</h1> ... SQL", True),
    ],
)
def test_a_quote_may_leave_out_its_middle(copied, missing):
    assert grounds(copied).missing is missing


@pytest.mark.parametrize(
    ("text", "status"),
    [
        ("HTTP/1.1 500 Internal Server Error", True),
        ("HTTP/2 404", True),
        ("500", True),
        ("SQLSTATE 500", False),
        ("nginx/1.18.0", False),
    ],
)
def test_a_status_is_not_a_quote(text, status):
    assert is_a_status(text) is status


# The assessment


@pytest.mark.parametrize(
    "said",
    [
        "The answer gives `Server: nginx/1.18.0`.",
        "The version is 1.18.0, with the status 500.",
        "The Content-Type is html.",
        # To say that it is absent is not to have seen it.
        "There is no X-Frame-Options header.",
        "The answer does not have `Strict-Transport-Security`.",
        'It is a "real" weakness.',
        "The verdict is `TRUE_POSITIVE`, from E1.",
        "The page starts with `<h1>Search<h1/>`.",
    ],
)
def test_what_is_named_was_read(said):
    assert not ground(answered(said), (alert(), exchange()), ()).unseen


@pytest.mark.parametrize(
    "said",
    [
        "The answer gives X-Powered-By.",
        "The version is 2.4.1.",
        "It answers with the status 200.",
        "It holds `root:x:0:0`.",
        "The page starts with `<h1>Find</h1>`.",
        'The page says "password=1234".',
        # The first sentence is right, and does not save the second.
        "There is no such header. The page gives `X-Debug: 1`.",
    ],
)
def test_what_is_named_and_was_not_read_is_told(said):
    assert ground(answered(said), (alert(), exchange()), ()).unseen


def test_a_header_that_had_no_room_was_not_read():
    said = answered("The server is `nginx/1.18.0`.")
    assert ground(said, (alert(), exchange()), ("EXCHANGE of E1",)).unseen


# What it changes to a verdict


def state(category: Category, reading: Grounds, **evidence: object) -> ValidationState:
    known = {"quoted": True, "has_exchange": True, "exchange_read": True, "headers_whole": True}
    return ValidationState(
        finding_id="0b9c2f0e-0000-4000-8000-000000000001",
        category=category,
        grounds=reading,
        references={
            "E1": Reference.model_validate(
                {"kind": ReferenceKind.EVIDENCE, "id": "1"} | known | evidence
            )
        },
        consulted=[
            Consultation(source=Source.EVIDENCE),
            Consultation(source=Source.EXCHANGE, reference="E1"),
        ],
    )


ANSWER = Grounds(given=True, in_answer=True)
QUOTE = Grounds(given=True, in_quote=True)
SENT = Grounds(given=True)
FAMILIES = [
    Category.SQL_INJECTION,
    Category.CROSS_SITE_SCRIPTING,
    Category.BROKEN_ACCESS_CONTROL,
    Category.SERVER_SIDE_REQUEST_FORGERY,
]


@pytest.mark.parametrize("family", FAMILIES)
@pytest.mark.parametrize("verdict", [Verdict.TRUE_POSITIVE, Verdict.FALSE_POSITIVE])
def test_an_attack_is_judged_on_what_the_application_answered(family, verdict):
    said = answered(verdict=verdict)
    assert problem_of(said, state(family, ANSWER)) is None
    # The answer is stored: the words of the scanner are not enough.
    for other in (QUOTE, SENT):
        assert problem_of(said, state(family, other)) is Problem.NOT_THE_ANSWER
        assert problem_of(said, state(family, other, quoted=False)) in {
            Problem.ATTACK_UNPROVEN,
            # One answer does not refute a delay or a comparison.
            Problem.FALSE_POSITIVE_UNPROVEN,
        }
    assert problem_of(said, state(family, Grounds())) is Problem.NO_EXCERPT


@pytest.mark.parametrize("family", FAMILIES)
def test_without_a_stored_answer_a_quote_confirms_and_never_refutes(family):
    alone = {"has_exchange": False, "exchange_read": False, "headers_whole": False}
    confirmed, refuted = answered(), answered(verdict="FALSE_POSITIVE")
    assert problem_of(confirmed, state(family, QUOTE, **alone)) is None
    # What was sent does not show that it worked. The quote may.
    assert problem_of(confirmed, state(family, SENT, **alone)) is Problem.NOT_THE_ANSWER
    # A delay, or a comparison: the scanner quoted nothing.
    silent = state(family, SENT, **alone, quoted=False)
    assert problem_of(confirmed, silent) is Problem.NO_EVIDENCE
    for seen in (state(family, QUOTE, **alone), silent):
        assert problem_of(refuted, seen) is Problem.FALSE_POSITIVE_UNPROVEN


@pytest.mark.parametrize("family", FAMILIES)
def test_an_echo_only_proves_that_the_page_repeats_what_it_is_sent(family):
    told = ANSWER.model_copy(update={"echo": True})
    expected = None if family is Category.CROSS_SITE_SCRIPTING else Problem.NOT_THE_ANSWER
    assert problem_of(answered(), state(family, told)) is expected


def test_one_normal_answer_does_not_refute_a_delay_or_a_comparison():
    seen = state(Category.SQL_INJECTION, ANSWER, quoted=False)
    refuted = answered(verdict="FALSE_POSITIVE")
    assert problem_of(refuted, seen) is Problem.FALSE_POSITIVE_UNPROVEN


@pytest.mark.parametrize(
    ("reading", "problem"),
    [
        (Grounds(given=True, missing=True), Problem.EXCERPT_NOT_FOUND),
        (Grounds(), Problem.NO_EXCERPT),
        (Grounds(given=True, in_answer=True, unseen=True), Problem.UNSEEN_DETAIL),
        (ANSWER, None),
    ],
)
def test_a_verdict_comes_with_the_words_that_show_it(reading, problem):
    seen = state(Category.INFORMATION_DISCLOSURE, reading)
    assert problem_of(answered(), seen) is problem


def test_an_open_verdict_has_nothing_to_copy():
    said = answered(verdict="INCONCLUSIVE", open_questions=["The code of the query."])
    assert problem_of(said, state(Category.SQL_INJECTION, Grounds())) is None


def test_what_is_absent_has_nothing_to_copy():
    seen = state(Category.SECURITY_HEADERS, Grounds(), quoted=False)
    seen.absence = True
    assert problem_of(answered(), seen) is None
    # What is there can be copied.
    assert problem_of(answered(verdict="FALSE_POSITIVE"), seen) is Problem.NO_EXCERPT


@pytest.mark.parametrize(
    ("absent", "problem"),
    [
        # The code read the headers: the verdict does not rest on what the model copied.
        (True, None),
        # It cannot tell: a model that invents a quote is not followed.
        (None, Problem.EXCERPT_NOT_FOUND),
    ],
)
def test_a_wrong_copy_of_what_is_absent_is_only_left_out(absent, problem):
    seen = state(Category.SECURITY_HEADERS, Grounds(given=True, missing=True), absent=absent)
    seen.absence = True
    assert problem_of(answered(), seen) is problem


def test_a_clumsy_text_is_refused_once():
    seen = state(Category.INFORMATION_DISCLOSURE, ANSWER.model_copy(update={"unseen": True}))
    assert problem_of(answered(), seen) is Problem.UNSEEN_DETAIL
    seen.unseen_told = True
    assert problem_of(answered(), seen) is None


@pytest.mark.parametrize(
    ("said", "problem"),
    [
        ("This is a FALSE_POSITIVE, clearly.", Problem.OTHER_VERDICT),
        ("The page of E7 shows it.", Problem.UNKNOWN_REFERENCE),
        ("The page of E1 shows it.", None),
    ],
)
def test_the_text_and_the_verdict_agree(said, problem):
    assert problem_of(answered(said), state(Category.COOKIES, ANSWER)) is problem


# What the code knows by itself


@pytest.mark.parametrize(
    ("alert_ref", "param", "header", "absent"),
    [
        ("10021", None, "Server: x", True),
        ("10021", None, "X-Content-Type-Options: NoSniff", False),
        ("10021-1", None, "X-Content-Type-Options: nosniff", False),
        ("10021", None, "X-Content-Type-Options: other", True),
        ("10038-1", None, "Content-Security-Policy: default-src 'self'", False),
        ("10038-1", None, "Content-Security-Policy-Report-Only: default-src 'self'", True),
        ("10035-1", None, "strict-transport-security: max-age=1", False),
        ("10020-1", None, "Server: x", True),
        # Framing is refused in another way: a person or the model says what it is worth.
        ("10020-1", None, "Content-Security-Policy: frame-ancestors 'none'", None),
        ("10010", "sid", "Set-Cookie: sid=***; Path=/", True),
        ("10010", "sid", "Set-Cookie: sid=***; HttpOnly", False),
        ("10011", "sid", "Set-Cookie: other=***; Path=/", None),
        # `default-src` does not cover them.
        ("10055-13", None, "Content-Security-Policy: default-src 'none'", True),
        (
            "10055-13",
            None,
            "Content-Security-Policy: base-uri 'none'; Form-Action 'self'; frame-ancestors *",
            None,
        ),
        ("10055-13", None, "Server: x", None),
        # These are about a value, not about an absence.
        ("10038-4", None, "Server: x", None),
        ("10037", None, "Server: x", None),
    ],
)
def test_an_absence_is_checked_without_the_model(alert_ref, param, header, absent):
    head = f"HTTP/1.1 200 OK\r\n{header}\r\nContent-Type: text/html\r\n"
    assert is_absent(alert_ref, param, head) is absent


@pytest.mark.parametrize(
    ("verdict", "absent", "problem"),
    [
        ("TRUE_POSITIVE", False, Problem.CONTRADICTED),
        ("FALSE_POSITIVE", True, Problem.CONTRADICTED),
        ("TRUE_POSITIVE", True, None),
        ("FALSE_POSITIVE", False, None),
        ("TRUE_POSITIVE", None, None),
    ],
)
def test_a_verdict_that_the_headers_deny_is_refused(verdict, absent, problem):
    seen = state(Category.SECURITY_HEADERS, ANSWER, absent=absent)
    seen.absence = True
    assert problem_of(answered(verdict=verdict), seen) is problem


def test_an_evidence_whose_headers_were_not_read_does_not_hide_the_contradiction():
    seen = state(Category.SECURITY_HEADERS, ANSWER, absent=True)
    seen.references["E2"] = Reference(kind=ReferenceKind.EVIDENCE, id="2", quoted=True)
    refuted = answered(verdict="FALSE_POSITIVE", supporting=["E1", "E2"])
    assert problem_of(refuted, seen) is Problem.CONTRADICTED


def test_another_page_that_disagrees_is_told_and_refuses_nothing():
    seen = state(Category.SECURITY_HEADERS, ANSWER, absent=True)
    seen.absence = True
    seen.references["E2"] = seen.references["E1"].model_copy(update={"id": "2", "absent": False})
    assert problem_of(answered(), seen) is None
    assert problem_of(answered(supporting=["E1", "E2"]), seen) is None
    assert against(Verdict.TRUE_POSITIVE, seen) == ["E2"]
    assert against(Verdict.FALSE_POSITIVE, seen) == ["E1"]
    assert against(Verdict.INCONCLUSIVE, seen) == against(None, seen) == []


@pytest.mark.parametrize(
    ("rule", "family"),
    [
        *((rule, "SQL_INJECTION") for rule in (40018, 40019, 40022, 40024, 40027)),
        *((rule, "CROSS_SITE_SCRIPTING") for rule in (40012, 40014, 40026)),
        *((rule, "BROKEN_ACCESS_CONTROL") for rule in (0, 6, 10028, 10102, 10202, 20019)),
        (40046, "SERVER_SIDE_REQUEST_FORGERY"),
    ],
)
def test_the_rules_of_each_family(rule, family):
    assert category_of(rule) == family
