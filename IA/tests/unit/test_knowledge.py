"""How the public documents are read and cut, without any service."""

import re

import httpx
import pytest

from app.integrations import github
from app.integrations.github import DownloadError
from app.modules.knowledge import sources
from app.modules.knowledge.enums import KnowledgeSource, PassageKind
from app.modules.knowledge.evaluate import Rank, document_name, load_questions, report
from app.modules.knowledge.passages import MAX_CHARS, split
from tests.support.knowledge_stub import COMMIT, SQL_GUIDE, KnowledgeStub, weakness

NOTHING = re.compile(r"(?!)")
SENTENCE = "This sentence is long enough to be kept, whatever the section it is in. "


@pytest.fixture
def web(monkeypatch) -> KnowledgeStub:
    stub = KnowledgeStub()
    monkeypatch.setattr(sources, "web_client", stub.client)
    return stub


# Passages


def test_a_passage_knows_its_headings_and_stays_in_its_section():
    found = split(f"# Title\n\n## A `b`\n\n### C\n\n{SENTENCE}\n\n## D\n\n{SENTENCE}\n", NOTHING)
    assert [section.headings for section in found] == [("A b", "C"), ("D",)]


def test_a_long_section_is_cut_between_sentences():
    found = split(f"# Title\n\n{SENTENCE * 90}", NOTHING)
    assert len(found) > 2
    for section in found:
        assert len(section.content) <= MAX_CHARS
        assert section.content.endswith("in.")


def test_a_block_of_code_is_whole():
    code = "```python\n" + "\n\n".join(f"value_{n} = {n}" for n in range(200)) + "\n```"
    found = split(f"# Title\n\n{SENTENCE * 20}\n\n{code}", NOTHING)
    assert found[-1].content == code


def test_a_very_long_block_of_code_is_cut_between_lines():
    code = "```python\n" + "\n".join(f"value_{n} = {n}" for n in range(900)) + "\n```"
    found = split(f"# Title\n\n{code}", NOTHING)
    assert len(found) > 1
    for section in found:
        assert section.content.startswith("```python\n")
        assert section.content.endswith("\n```")


def test_what_a_page_needs_is_removed_but_not_in_the_code():
    text = f"# T\n\n{SENTENCE}See [the guide](https://a.example) and **this** `<b>[x](y)</b>`."
    assert split(text, NOTHING)[0].content.endswith("See the guide and this `<b>[x](y)</b>`.")


def test_a_skipped_heading_takes_what_is_below_it():
    text = f"# T\n\n## References\n\n### Books\n\n{SENTENCE}\n\n## Kept\n\n{SENTENCE}"
    assert [s.headings for s in split(text, re.compile("References"))] == [("Kept",)]


# Sources


async def test_each_source_is_read(web):
    readings = await sources.download()
    guides = readings[KnowledgeSource.CHEAT_SHEETS]
    assert guides.version == COMMIT
    assert {p.title for p in guides.passages} == {
        "SQL Injection Prevention Cheat Sheet",
        "HTTP Security Response Headers Cheat Sheet",
    }
    statement = guides.passages[1]
    assert statement.kind is PassageKind.FIX
    assert statement.url == (
        "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html"
        "#defense-option-1-prepared-statements"
    )
    assert "prepareStatement(query)" in statement.content
    assert not any("References" in p.headings for p in guides.passages)

    catalog = readings[KnowledgeSource.CWE]
    assert catalog.version == "5.1"
    about, fix = catalog.passages[:2]
    assert (about.kind, fix.kind) == (PassageKind.WEAKNESS, PassageKind.FIX)
    assert about.title == "CWE-89: SQL Injection"
    assert about.refs == ("CWE-89",)
    assert about.broader == ("CWE-74",)
    assert fix.content.startswith("Implementation: Use an API")

    described, background, prevented = readings[KnowledgeSource.TOP_10].passages
    assert described.title == "A05:2025 Injection"
    assert described.headings == ("Description",)
    assert described.refs == ("A05:2025", "CWE-74", "CWE-89")
    assert (background.kind, prevented.kind) == (PassageKind.RISK, PassageKind.FIX)

    assert readings[KnowledgeSource.API_TOP_10].passages[0].refs == ("API7:2023", "CWE-918")


async def test_nobody_is_named_to_the_sites(web, monkeypatch):
    await sources.download()
    assert {request.headers["User-Agent"] for request in web.requests} == {"security-documentation"}
    async with github.web_client("documents") as http:
        assert not http.follow_redirects
    assert {request.url.host for request in web.requests} == {
        "api.github.com",
        "raw.githubusercontent.com",
        "cwe.mitre.org",
    }


async def test_a_passage_keeps_its_identifier_until_it_changes(web):
    before = (await sources.download())[KnowledgeSource.CHEAT_SHEETS].passages
    web.commit = "c" * 40
    web.guides["SQL_Injection_Prevention_Cheat_Sheet.md"] = SQL_GUIDE.replace("helps", "teaches")
    after = (await sources.download())[KnowledgeSource.CHEAT_SHEETS].passages
    assert [a.id == b.id for a, b in zip(before, after, strict=True)] == [False, True, True]


@pytest.mark.parametrize("heading", ["Examples of injections", "Vulnerability: Injection"])
async def test_what_shows_a_flaw_is_not_a_fix(web, heading):
    web.guides["SQL_Injection_Prevention_Cheat_Sheet.md"] = (
        f"{SQL_GUIDE}\n## {heading}\n\n### In Java\n\n{SENTENCE}\n"
    )
    guides = (await sources.download())[KnowledgeSource.CHEAT_SHEETS].passages
    shown = [p.headings for p in guides if p.kind is PassageKind.WEAKNESS]
    assert shown == [(heading, "In Java")]


async def test_a_list_of_attacks_is_never_downloaded(web):
    web.guides["XSS_Filter_Evasion_Cheat_Sheet.md"] = "# Attacks"
    await sources.download()
    assert not any("Evasion" in str(request.url) for request in web.requests)


@pytest.mark.parametrize(
    ("address", "status"),
    [("cwec_latest", 500), ("cwec_latest", 302), ("SQL_Injection", 404), ("Top10", 403)],
)
async def test_one_source_that_fails_stops_everything(web, address, status):
    web.faults[address] = status
    with pytest.raises(DownloadError):
        await sources.download()
    assert "127.0.0.1" not in {request.url.host for request in web.requests}


@pytest.mark.parametrize(
    "prologue",
    ['<!DOCTYPE a [<!ENTITY b "c">]>', "<broken", '<!DOCTYPE a SYSTEM "file:///etc/passwd">'],
)
async def test_a_catalog_that_declares_something_is_refused(web, prologue):
    web.prologue = prologue
    with pytest.raises(DownloadError, match="expected format"):
        await sources.download()


async def test_a_file_that_is_too_large_is_refused(web, monkeypatch):
    monkeypatch.setattr(sources, "_MAX_ARCHIVE_BYTES", 100)
    with pytest.raises(DownloadError, match="too large"):
        await sources.download()


async def test_an_archive_cannot_grow_for_ever(web, monkeypatch):
    web.weaknesses = (weakness(1, "Large", "A" * 100_000),)
    monkeypatch.setattr(sources, "_MAX_CATALOG_BYTES", 50_000)
    with pytest.raises(DownloadError, match="expected format"):
        await sources.download()


@pytest.mark.parametrize("name", ["../secrets.md", "a/b.md", "a b.md"])
async def test_a_file_cannot_change_the_address(web, name):
    web.guides[name] = "# T"
    with pytest.raises(DownloadError, match="incomplete"):
        await sources.download()


async def test_an_answer_that_is_not_a_list_is_refused(monkeypatch):
    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>")

    transport = httpx.MockTransport(answer)
    monkeypatch.setattr(sources, "web_client", lambda _name: httpx.AsyncClient(transport=transport))
    with pytest.raises(DownloadError, match="GitHub"):
        await sources.download()


# Evaluation


def test_the_questions_can_be_read():
    questions = load_questions()
    assert len(questions) >= 50
    assert sum(question.held_out for question in questions) >= 15


def test_a_document_is_named_by_its_address():
    guide = "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#a"
    assert document_name(guide) == "Password_Storage"
    assert document_name("https://top10.owasp.org/2025/A05_2025-Injection/") == "A05_2025-Injection"


def test_the_measures_are_the_usual_ones():
    ranks = [Rank("A", False, 1), Rank("A", False, 4), Rank("A", False, 10), Rank("A", True, None)]
    _, open_, held = report(ranks)
    assert open_.split() == ["A", "3", "0.67", "0.45"]
    assert held.split() == ["A", "1", "held", "out", "0.00", "0.00"]
