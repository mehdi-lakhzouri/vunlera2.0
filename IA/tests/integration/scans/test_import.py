"""The report of a scan that somebody ran elsewhere."""

import asyncio
import json
from uuid import uuid4

import pytest

from tests.integration.scans.conftest import ACTIVE_RULE, APP, LAB_SCOPE, PASSIVE_RULE, SCOPE
from tests.support.processes import ROOT, run
from tests.support.scan_stub import SECRET


def instance(url: str = f"{APP}/a?id=1", **fields: str) -> dict:
    return {
        "id": "3",
        "uri": url,
        "method": "GET",
        "param": "",
        "attack": "",
        "evidence": "",
        "otherinfo": "",
    } | fields


def reported(rule: int = PASSIVE_RULE, *instances: dict, **fields: str) -> dict:
    """An alert as the report "Traditional JSON" of ZAP 2.17 writes it."""
    listed = instances or (instance(),)
    return {
        "pluginid": str(rule),
        "alertRef": f"{rule}-1",
        "alert": f"Rule {rule}",
        "name": f"Rule {rule}",
        "riskcode": "2",
        "confidence": "3",
        "riskdesc": "Medium (High)",
        "desc": "<p>What ZAP says.</p>",
        "count": str(len(listed)),
        "solution": "",
        "otherinfo": "",
        "reference": "",
        "cweid": "693",
        "wascid": "-1",
        "sourceid": "1",
        "instances": list(listed),
    } | fields


def report(*alerts: dict, **fields) -> dict:
    site = {"@name": APP, "@host": "shop.example.com", "@port": "443", "@ssl": "true"}
    return {
        "@programName": "ZAP",
        "@version": "2.17.0",
        "@generated": "Thu, 25 Dec 2026 10:00:00",
        "created": "2026-12-25T10:00:00Z",
        "insights": [],
        "site": [site | {"alerts": list(alerts or (reported(),))}],
    } | fields


def body(*alerts: dict, **changes) -> dict:
    return {
        "id": str(uuid4()),
        "name": "From the CI",
        "scope": SCOPE,
        "report": report(*alerts),
    } | changes


async def test_a_report_becomes_a_finished_scan(api, data):
    sent = body(
        reported(PASSIVE_RULE, instance(evidence="x-powered-by"), instance(f"{APP}/b")),
        reported(ACTIVE_RULE, instance(param="id", attack="'\"<b>"), riskcode="3"),
    )
    response = await api("POST", "/import", sent)
    assert response.status_code == 201, response.text
    scan = response.json()["data"]
    assert (scan["id"], scan["status"], scan["type"]) == (sent["id"], "COMPLETED", "FULL")
    # The date of the report. See test_findings.py for those that have none.
    assert scan["finishedAt"] == "2026-12-25T10:00:00Z"
    assert scan["startedAt"] is None
    assert scan["effectiveConfiguration"] is None
    assert scan["summary"] == {
        "resources": None,
        "messages": None,
        "alerts": {"high": 1, "medium": 2, "low": 0, "informational": 0},
        "pendingAnalysis": None,
        "signIn": None,
        "attack": None,
        "apiImport": None,
        "callbacks": None,
        "analysis": None,
        "retries": 0,
        "partial": False,
        "warnings": [],
    }
    found = await data("GET", f"/{scan['id']}/alerts")
    assert [(a["pluginId"], a["risk"]) for a in found["items"]] == [
        (ACTIVE_RULE, "HIGH"),
        (PASSIVE_RULE, "MEDIUM"),
        (PASSIVE_RULE, "MEDIUM"),
    ]
    assert found["items"][0]["attack"] == "'\"<b>"
    # It is not a scan of Vunlera: it never starts.
    assert (await api("POST", f"/{scan['id']}/cancel")).status_code == 409
    assert (await data("POST", f"/{scan['id']}/archive"))["archivedAt"]


@pytest.mark.parametrize(
    ("alerts", "expected"),
    [
        ([reported(PASSIVE_RULE)], "BASELINE"),
        ([reported(ACTIVE_RULE)], "ACTIVE"),
        # Not in the catalog.
        ([reported(987, instance(attack="x"))], "ACTIVE"),
        ([reported(987)], "BASELINE"),
    ],
)
async def test_the_rules_tell_the_type(data, alerts, expected):
    assert (await data("POST", "/import", body(*alerts)))["type"] == expected


async def test_only_what_is_in_the_scope_is_kept(api, data):
    mixed = body(
        reported(
            PASSIVE_RULE,
            instance(),
            instance(f"{APP}/admin/users"),
            instance("https://elsewhere.example/", evidence="not ours"),
        )
    )
    scan = await data("POST", "/import", mixed)
    assert scan["summary"]["warnings"] == ["OUT_OF_SCOPE_IGNORED"]
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1

    refusal = await api("POST", "/import", body(scope=LAB_SCOPE))
    assert refusal.status_code == 400
    assert "inside the scope" in refusal.text


async def test_the_secrets_of_a_report_are_hidden(data):
    alert = reported(PASSIVE_RULE, instance(f"{APP}/?token={SECRET}", evidence=f"sid={SECRET}"))
    scan = await data("POST", "/import", body(alert))
    assert SECRET not in json.dumps(await data("GET", f"/{scan['id']}/alerts"))


async def test_many_alerts_are_bounded(data, monkeypatch):
    monkeypatch.setattr("app.modules.scans.imports.MAX_ALERTS", 2)
    scan = await data("POST", "/import", body(reported(PASSIVE_RULE, *[instance()] * 5)))
    assert scan["summary"]["warnings"] == ["RESULTS_TRUNCATED"]
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 2


@pytest.mark.parametrize(
    "wrong",
    [
        {},
        {"@programName": "Burp", "site": []},
        {"@programName": "ZAP"},
        report(reported(riskcode="9")),
        report(reported(pluginid="-1")),
        report(reported(pluginid="99999999999")),
    ],
)
async def test_another_file_is_refused(api, db, wrong):
    refusal = await api("POST", "/import", body(report=wrong))
    assert refusal.status_code == 400, refusal.text
    # One sentence that a person can use, not the place of a field inside the file.
    assert refusal.json()["error"]["details"] == [
        {"field": "report", "messages": ["must be the JSON report of ZAP"]}
    ]
    assert await db.fetchval("SELECT count(*) FROM scans") == 0


async def test_the_same_import_twice_makes_one_scan(api, data):
    sent = body()
    await data("POST", "/import", sent)
    assert (await api("POST", "/import", sent)).status_code == 409


async def test_a_report_may_be_larger_than_another_request(client, api, settings):
    size = settings.request_max_body_bytes + 1
    large = body(reported(PASSIVE_RULE, instance(evidence="x" * size)))
    assert (await api("POST", "/import", large)).status_code == 201
    assert (await api("POST", "/preview", large)).status_code == 413
    too_large = body(
        reported(PASSIVE_RULE, instance(evidence="x" * settings.scan_report_max_bytes))
    )
    assert (await api("POST", "/import", too_large)).status_code == 413


async def test_going_back_removes_what_the_schema_cannot_hold(data, db):
    """The imports, and the errors that did not exist."""
    kept = await data("POST", "", {"id": str(uuid4()), "name": "Mine", "type": "FULL"})
    await data("POST", "/import", body())
    for command in (("downgrade", "0009_scan_runs"), ("upgrade", "head")):
        result = await asyncio.to_thread(run, "alembic", "-c", str(ROOT / "alembic.ini"), *command)
        assert result.returncode == 0, result.stderr
    await db.reload_schema_state()
    assert [str(row["id"]) for row in await db.fetch("SELECT id FROM scans")] == [kept["id"]]
    assert await db.fetchval("SELECT count(*) FROM scan_alerts") == 0
