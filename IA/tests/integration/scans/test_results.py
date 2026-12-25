"""What a scan found, and who can read it."""

from uuid import uuid4

import pytest

from tests.support.scan_stub import APP, SECRET, alert


async def test_alerts_keep_what_zap_said(run_scan, data, lab, db):
    await db.execute(
        "UPDATE zap_rules SET description = 'What it means', solution = 'What to do',"
        " reference_urls = '[\"https://example.org\"]', documentation_version = '2.17.1',"
        " documentation_url = 'https://www.zaproxy.org/docs/alerts/10038/'"
        " WHERE plugin_id = 10038"
    )
    lab.alerts = [
        alert(10010, risk="Low", confidence="False Positive", cweid="0"),
        alert(10038, f"{APP}/about?token={SECRET}", evidence=f"sid={SECRET}", param="CSP"),
        alert(10020, risk="High", confidence="Confirmed", other=f"Cookie: a={SECRET}"),
    ]
    scan = await run_scan()
    found = await data("GET", f"/{scan['id']}/alerts")
    assert [(a["risk"], a["confidence"]) for a in found["items"]] == [
        ("HIGH", "CONFIRMED"),
        ("MEDIUM", "HIGH"),
        ("LOW", "FALSE_POSITIVE"),
    ]
    known = found["items"][1]
    assert known | {"id": ""} == {
        "id": "",
        "pluginId": 10038,
        "alertRef": "10038",
        "name": "Rule 10038",
        "risk": "MEDIUM",
        "confidence": "HIGH",
        "cweId": 693,
        "wascId": None,
        "url": f"{APP}/about?token=***",
        "method": "GET",
        "param": "CSP",
        "attack": None,
        "evidence": "sid=[REDACTED]",
        "details": None,
        "description": "What it means",
        "remediation": "What to do",
        "referenceUrls": ["https://example.org"],
        "documentationUrl": "https://www.zaproxy.org/docs/alerts/10038/",
    }
    # Not in the catalog: nothing is invented.
    assert found["items"][0]["remediation"] is None
    assert found["items"][2]["cweId"] is None
    assert scan["summary"]["alerts"] == {"high": 1, "medium": 1, "low": 1, "informational": 0}


async def test_no_secret_is_stored(run_scan, lab, db):
    lab.pages.append(f"{APP}/reset?session={SECRET}")
    lab.alerts = [alert(evidence=f"Set-Cookie: sid={SECRET}", other=SECRET, param=SECRET)]
    await run_scan()
    for table in ("scans", "scan_resources", "scan_alerts"):
        rows = await db.fetch(f"SELECT t::text AS content FROM {table} t")
        assert rows
        assert not [row for row in rows if SECRET in row["content"]]


@pytest.mark.parametrize(
    ("query", "total"),
    [
        ({"risk": "HIGH"}, 1),
        ({"confidence": "LOW"}, 1),
        ({"pluginId": 10038}, 1),
        ({"search": "about"}, 1),
        ({"search": "Rule"}, 2),
        ({"risk": "LOW"}, 0),
    ],
)
async def test_filters_the_alerts(run_scan, data, lab, query, total):
    lab.alerts = [alert(risk="High"), alert(10020, f"{APP}/about", confidence="Low")]
    scan = await run_scan(preset="FAST")
    found = await data("GET", f"/{scan['id']}/alerts", **query)
    assert found["total"] == len(found["items"]) == total


async def test_resources_and_their_tree(run_scan, data, api):
    scan = await run_scan()
    path = f"/{scan['id']}"
    spider = await data("GET", f"{path}/resources", source="CLIENT_SPIDER", limit=1, page=2)
    assert (spider["total"], len(spider["items"])) == (2, 1)
    assert (await data("GET", f"{path}/resources", search="items"))["total"] == 1

    response = await api("GET", f"{path}/site-tree")
    assert response.json()["data"] == [
        {"name": APP, "path": APP, "resources": 5, "hasChildren": True}
    ]
    below = (await api("GET", f"{path}/site-tree", parent=APP)).json()["data"]
    assert [(node["name"], node["hasChildren"]) for node in below] == [
        ("about", False),
        ("api", True),
        ("profile", False),
    ]


async def test_the_results_are_bounded(run_scan, data, lab, monkeypatch):
    monkeypatch.setattr("app.modules.scans.collection.MAX_RESOURCES", 2)
    monkeypatch.setattr("app.modules.scans.collection.MAX_ALERTS", 1)
    monkeypatch.setattr("app.integrations.zap.passive._PAGE", 2)
    lab.alerts = [alert(), alert(), alert()]
    scan = await run_scan()
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["resources"] == 2
    assert scan["summary"]["warnings"] == ["RESULTS_TRUNCATED"]
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1


async def test_the_results_of_another_target_do_not_exist(run_scan, api):
    scan = await run_scan(preset="FAST")
    for path in ("", "/resources", "/site-tree", "/alerts"):
        for other in ({"target": str(uuid4())}, {"project": str(uuid4())}):
            assert (await api("GET", f"/{scan['id']}{path}", **other)).status_code == 404
    for action in ("start", "cancel"):
        body = None if action == "cancel" else {}
        response = await api("POST", f"/{scan['id']}/{action}", body, target=str(uuid4()))
        assert response.status_code in {400, 404}


async def test_two_scans_do_not_share_their_results(run_scan, data, lab):
    first = await run_scan(preset="FAST")
    lab.pages, lab.alerts = [f"{APP}/", f"{APP}/second"], [alert(10020)]
    second = await run_scan(preset="FAST")
    found = await data("GET", f"/{second['id']}/resources")
    assert {item["url"] for item in found["items"]} == {f"{APP}/", f"{APP}/second"}
    alerts = await data("GET", f"/{second['id']}/alerts")
    assert [a["pluginId"] for a in alerts["items"]] == [10020]
    assert (await data("GET", f"/{first['id']}/resources"))["total"] == 3
