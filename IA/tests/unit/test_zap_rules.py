import pytest

from app.integrations.zap.client import InstalledRule
from app.integrations.zap.enums import ZapRisk, ZapRuleType
from app.integrations.zap.rules.documentation import (
    Documentation,
    DocumentationError,
    alerts_of,
    parse,
)
from app.integrations.zap.rules.sync import Installation, catalog
from tests.support.documentation_stub import VERSION, page

ADD_ONS = {"ascanrules": "79.0.0", "pscanrules": "73.0.0"}


def test_a_page_is_read():
    alert = parse("10038-1", page("CSP Header Not Set", body="First.\n\nSecond.\n").encode())
    assert alert.model_dump() == {
        "title": "CSP Header Not Set",
        "description": "First.\n\nSecond.",
        "solution": "Fix it.",
        "risk": ZapRisk.MEDIUM,
        "cwe_id": 693,
        "wasc_id": 15,
        "reference_urls": ["https://example.org/a"],
        "tags": ["OWASP_2021_A05"],
        "add_on_id": "pscanrules",
        "help_url": "https://www.zaproxy.org/docs/desktop/addons/rules/#id",
    }


def test_what_a_page_leaves_out_is_null():
    alert = parse("1", b"---\r\ntitle: Old\r\nreferences: \r\ncwe: \r\n---\r\n")
    fields = alert.model_dump(exclude={"title"})
    assert {name for name, value in fields.items() if value} == set()
    assert (alert.risk, alert.cwe_id, alert.reference_urls, alert.tags) == (None, None, [], [])


@pytest.mark.parametrize(
    ("written", "risk"),
    [("Informational", "INFORMATIONAL"), ("Info", "INFORMATIONAL"), ("Unheard of", None)],
)
def test_risks(written, risk):
    assert parse("1", page("X", risk=written).encode()).risk == risk


def test_unsafe_links_and_values_are_dropped():
    links = ["javascript:alert(1)", "https://example.org", "file:///etc/passwd"]
    alert = parse(
        "1", page("X", references=links, help="https://evil.example/", cwe=-1, wasc="x").encode()
    )
    assert alert.reference_urls == ["https://example.org"]
    assert (alert.help_url, alert.cwe_id, alert.wasc_id) == (None, None, None)


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"<html>",
        b"---\ntitle: [\n---\n",
        b"---\nrisk: High\n---\n",
        b"---\n- a\n---\n",
        b"---\ntitle: !!python/object/apply:os.getcwd []\n---\n",
        b"\xff---\n",
    ],
)
def test_an_unreadable_page_is_an_error(content):
    with pytest.raises(DocumentationError, match="10038-1"):
        parse("10038-1", content)


def test_a_page_that_only_lists_alerts_is_skipped():
    files = ["_index.md", "10038.md", "10038-1.md", "10038-2.md", "10020.md", "100380.md", "x"]
    assert sorted(alerts_of({10038, 10020, 7}, files)) == ["10020", "10038-1", "10038-2"]


def _installed(identifier: int, **fields: str) -> InstalledRule:
    return InstalledRule.model_validate({"id": str(identifier), "name": "Rule"} | fields)


def _catalog(documented: dict[str, str], *rules: InstalledRule):
    zap = Installation("2.17.1", ADD_ONS, {ZapRuleType.ACTIVE: list(rules)})
    alerts = {ref: parse(ref, content.encode()) for ref, content in documented.items()}
    return catalog(zap, Documentation(version=VERSION, alerts=alerts))


def test_each_alert_has_an_entry_that_names_its_rule():
    found = _catalog({"10038-1": page("One"), "10038-2": page("Two")}, _installed(10038))
    assert {ref: (r.content["plugin_id"], r.content["name"]) for ref, r in found.items()} == {
        "10038-1": (10038, "One"),
        "10038-2": (10038, "Two"),
    }
    assert found["10038-1"].origin == {
        "documentation_version": VERSION,
        "zap_version": "2.17.1",
        "add_on_version": "73.0.0",
    }


def test_a_rule_without_documentation_keeps_what_zap_says():
    [(ref, rule)] = _catalog({}, _installed(7, cweId="79", wascId="-1")).items()
    assert ref == "7"
    assert (rule.content["name"], rule.content["cwe_id"], rule.content["wasc_id"]) == (
        "Rule",
        79,
        None,
    )
    assert rule.content["documentation_url"] is None
    assert rule.origin["documentation_version"] is None


def test_the_documentation_decides_before_zap():
    found = _catalog({"7": page("X", cwe=80, wasc=None)}, _installed(7, cweId="79", wascId="8"))
    assert (found["7"].content["cwe_id"], found["7"].content["wasc_id"]) == (80, 8)


def test_an_add_on_that_is_not_installed_is_not_named():
    found = _catalog({"7": page("X", add_on="retire")}, _installed(7))
    assert found["7"].content["add_on_id"] is None
    assert found["7"].origin["add_on_version"] is None
