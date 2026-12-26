"""When two alerts are the same finding. The target is checked by the database."""

import pytest

from app.modules.findings.fingerprint import identify
from app.modules.scans.tables import ScanAlert

APP = "https://shop.example.com"
CSP_MISSING, CSP, XSS, SQL_INJECTION, PASSIVE_SCRIPT = 10038, 10055, 40012, 40018, 50001


def alert(plugin: int = XSS, url: str = f"{APP}/search?q=1", **fields: object) -> ScanAlert:
    values = {"alert_ref": str(plugin), "name": "Alert", "method": "GET", "param": None} | fields
    return ScanAlert(plugin_id=plugin, url=url, **values)


def same(one: ScanAlert, other: ScanAlert) -> bool:
    return identify(one).fingerprint == identify(other).fingerprint


def test_the_fingerprint_does_not_move():
    """Another value would duplicate every finding that is stored."""
    known = "d2ce906007cdff7e8cca49911939fc16c221b5ed74ed2e7774e897d7aa9a7284"
    assert identify(alert(param="q")).fingerprint == known


@pytest.mark.parametrize(
    ("one", "other"),
    [
        # What changes from one scan to the next.
        (alert(param="q", evidence="a", attack="b"), alert(param="q", evidence="c", attack="d")),
        (alert(param="q"), alert(param="q", url=f"{APP}/search?q=2&page=3")),
        (alert(url=f"{APP}/a?x=1&y=2"), alert(url=f"{APP}/a?y=9&x=8&x=7")),
        (alert(url=f"{APP}/a#top"), alert(url=f"{APP}/a")),
        (alert(url=f"{APP}/#/login?next=1"), alert(url=f"{APP}/#/login")),
        (alert(url="HTTPS://Shop.example.com:443"), alert(url=f"{APP}/")),
        # The confidence and the severity of the scanner are not its identity.
        (alert(risk="HIGH"), alert(risk="LOW")),
        # The name of an alert that is known by its reference.
        (alert(alert_ref="40012-1", name="XSS"), alert(alert_ref="40012-1", name="XSS (GET)")),
        (alert(SQL_INJECTION, name="SQL"), alert(SQL_INJECTION, name="SQL - MySQL")),
        # The configuration of a site, seen on two pages.
        (alert(CSP_MISSING, f"{APP}/a"), alert(CSP_MISSING, f"{APP}/b", method="POST")),
    ],
)
def test_the_same_finding(one, other):
    assert same(one, other)


@pytest.mark.parametrize(
    ("one", "other"),
    [
        (alert(), alert(SQL_INJECTION)),
        (alert(alert_ref="40012-1"), alert(alert_ref="40012-2")),
        (alert(param="q"), alert(param="sort")),
        (alert(param="q"), alert()),
        (alert(), alert(method="POST")),
        (alert(url=f"{APP}/users/1"), alert(url=f"{APP}/users/2")),
        (alert(url=f"{APP}/a"), alert(url=f"{APP}/a/")),
        (alert(url=f"{APP}/a?x=1"), alert(url=f"{APP}/a?y=1")),
        (alert(url=f"{APP}/#/login"), alert(url=f"{APP}/#/basket")),
        # Another application on the same machine, and the page without encryption.
        (alert(CSP_MISSING, APP), alert(CSP_MISSING, f"{APP}:8443")),
        (alert(CSP_MISSING, APP), alert(CSP_MISSING, "http://shop.example.com")),
        # Two cookies are two things to fix.
        (alert(10010, param="sid"), alert(10010, param="lang")),
        # Only the name tells them apart.
        (alert(PASSIVE_SCRIPT, name="One script"), alert(PASSIVE_SCRIPT, name="Another")),
        (alert(CSP, name="CSP: Wildcard"), alert(CSP, name="CSP: script-src")),
    ],
)
def test_two_findings(one, other):
    assert not same(one, other)


@pytest.mark.parametrize(
    ("raised", "url", "method"),
    [
        (alert(url=f"{APP}/a?token=***&b"), f"{APP}/a?b&token", "GET"),
        (alert(param="q"), f"{APP}/search", "GET"),
        (alert(CSP_MISSING), APP, None),
        # What cannot be read is kept as it is.
        (alert(url="***"), "***", "GET"),
        (alert(url="http://[broken/a", method=""), "http://[broken/a", None),
        (alert(CSP_MISSING, "***"), "***", None),
    ],
)
def test_where_it_is(raised, url, method):
    identity = identify(raised)
    assert (identity.url, identity.method) == (url, method)
