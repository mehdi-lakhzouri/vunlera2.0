"""The rules of a running scan that need neither ZAP nor a database."""

import pytest

from app.integrations.zap.session import inside
from app.modules.scans.configuration import ScanScope
from app.modules.scans.enums import ScanStatus
from app.modules.scans.lifecycle import ACTIVE, FINISHED, sources
from app.modules.scans.masking import mask_text, mask_url, secrets_in
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.results import tree_level

APP = "http://app.lab:3000"
JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl"


@pytest.fixture
def perimeter() -> Perimeter:
    return Perimeter(
        ScanScope(
            revision=1,
            base_url=f"{APP}/shop",
            allowed_origins=[APP],
            include_paths=["/shop"],
            exclude_paths=["/shop/admin"],
        )
    )


@pytest.mark.parametrize(
    ("url", "held"),
    [
        (f"{APP}/shop", True),
        (f"{APP}/shop/items?id=1", True),
        (f"{APP}/shopping", False),
        (f"{APP}/", False),
        (f"{APP}/shop/admin", False),
        (f"{APP}/shop/admin/users", False),
        (f"{APP}/shop/administration", True),
        # The same page, written otherwise.
        (f"{APP}/shop/%61dmin", False),
        (f"{APP}/shop/x/../admin/", False),
        (f"{APP}/shop//admin", False),
        ("https://app.lab:3000/shop", False),
        ("http://app.lab/shop", False),
        ("http://app.lab:3000@evil.example/shop", False),
        ("http://evil.example/shop", False),
        ("not an address", False),
    ],
)
def test_the_perimeter(perimeter, url, held):
    assert perimeter.holds(url) is held


def test_the_patterns_for_zap_are_quoted(perimeter):
    assert perimeter.included_patterns() == [rf"\Q{APP}/shop\E([/?#].*)?"]
    assert perimeter.excluded_patterns() == [rf"\Q{APP}/shop/admin\E([/?#].*)?"]
    # The whole origin. A text cannot leave its quotation either.
    assert inside(f"{APP}/") == rf"\Q{APP}\E([/?#].*)?"
    assert inside(r"a\E.*") == r"\Qa\E\\E\Q.*\E([/?#].*)?"


@pytest.mark.parametrize(
    ("url", "masked"),
    [
        (f"{APP}/items?page=2&sort=name", f"{APP}/items?page=2&sort=name"),
        (f"{APP}/#/login", f"{APP}/#/login"),
        (f"{APP}/a?token=abc&page=2", f"{APP}/a?token=***&page=2"),
        (f"{APP}/a?sessionId=1", f"{APP}/a?sessionId=***"),
        (f"{APP}/a?to=bob%40example.com", f"{APP}/a?to=***"),
        (f"{APP}/a;jsessionid=0123ABCD", f"{APP}/a;jsessionid=***"),
        (f"{APP}/reset/9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c", f"{APP}/reset/***"),
        (f"{APP}/main.9f8a7b6c5d4e3f2a1b0c9d8e.js", f"{APP}/main.9f8a7b6c5d4e3f2a1b0c9d8e.js"),
        ("http://bob:pass@app.lab/", "http://app.lab/"),
        (f"{APP}/{JWT}", f"{APP}/***"),
    ],
)
def test_addresses_lose_their_secrets(url, masked):
    assert mask_url(url) == masked


@pytest.mark.parametrize(
    ("text", "secret"),
    [
        (f"Authorization: Bearer {JWT}", JWT),
        ("Set-Cookie: sid=0123456789", "0123456789"),
        ("connect.sid=s3cr3t; path=/", "s3cr3t"),
        ("<input name=csrf_token=ab12>", "ab12"),
        ("card 4111 1111 1111 1111", "4111 1111"),
        ("9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c", "9f8a7b6c5d4e"),
        ("contact bob@example.com", "bob@example.com"),
        ('{"password": "hunter2"}', "hunter2"),
    ],
)
def test_evidence_loses_its_secrets(text, secret):
    masked = mask_text(text, 600)
    assert masked
    assert secret not in masked


def test_evidence_stays_useful_short_and_storable():
    assert mask_text('<script src="http://cdn.example/a.js">', 600) == (
        '<script src="http://cdn.example/a.js">'
    )
    assert mask_text("  ", 600) is None
    assert mask_text("a\x00b\ud800", 600) == "ab?"
    assert len(mask_text("word " * 5_000, 600) or "") == 600


@pytest.mark.parametrize(
    ("url", "values"),
    [
        (f"{APP}/io?EIO=4&transport=polling&t=PjX&sid=Made0Up1Test", ["Made0Up1Test"]),
        (f"{APP}/cart;jsessionid=ab12cd34?page=1000000", ["ab12cd34"]),
        (f"{APP}/#access_token=a%20b%20c%20d", ["a%20b%20c%20d", "a b c d"]),
        # Too short to be hidden everywhere.
        (f"{APP}/?code=12", []),
        (f"{APP}/?q=something", []),
        ("http://[", []),
    ],
)
def test_the_secrets_that_an_address_names(url, values):
    assert secrets_in(url) == values


def test_a_scan_runs_once():
    assert {ScanStatus.COMPLETED, ScanStatus.FAILED, ScanStatus.CANCELLED, ScanStatus.TIMEOUT} == (
        FINISHED
    )
    assert sources(ScanStatus.QUEUED) == {ScanStatus.READY}
    assert sources(ScanStatus.RUNNING) == {ScanStatus.QUEUED}
    assert sources(ScanStatus.COMPLETED) == {ScanStatus.RUNNING}
    # Only once ZAP confirmed, for a scan that runs.
    assert sources(ScanStatus.CANCELLED) == {ScanStatus.QUEUED, ScanStatus.CANCEL_REQUESTED}
    assert not any(sources(status) & FINISHED for status in ScanStatus)
    assert not ACTIVE & FINISHED


def test_the_tree_has_one_level_at_a_time():
    urls = [f"{APP}/", f"{APP}/api/items?page=1", f"{APP}/api/items/2", f"{APP}/apiary"]

    def level(parent):
        return [(n.name, n.path, n.resources, n.has_children) for n in tree_level(urls, parent)]

    assert level(None) == [(APP, APP, 4, True)]
    assert level(APP) == [
        ("api", f"{APP}/api", 2, True),
        ("apiary", f"{APP}/apiary", 1, False),
    ]
    assert level(f"{APP}/api") == [("items", f"{APP}/api/items", 2, True)]
    assert level(f"{APP}/nothing") == []
