"""The findings behind the alerts: what is merged, counted, kept, and told."""

import asyncio
import json
from datetime import UTC, datetime
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from sqlalchemy import text

from app.modules.findings import linking
from app.modules.findings.linking import Linked, link_scan
from app.modules.scans import runner
from tests.integration.scans.conftest import APP, PASSIVE_RULE
from tests.integration.scans.test_import import body, instance, reported
from tests.support.scan_stub import APP as LAB
from tests.support.scan_stub import SECRET, alert
from tests.support.tokens import bearer, service_token

XSS = 40012
JANUARY, FEBRUARY, MARCH = (datetime(2026, month, 1, tzinfo=UTC) for month in (1, 2, 3))


@pytest.fixture
def stored(db, place):
    """A scan that ended before the findings existed: its alerts have none."""

    async def add(
        *alerts: dict,
        at: datetime = JANUARY,
        status: str = "COMPLETED",
        target: str = place["targetId"],
        project: str = place["projectId"],
    ) -> UUID:
        scan = await db.fetchval(
            "INSERT INTO scans (id, project_id, target_id, name, type, preset, status, error,"
            " effective_configuration, configuration_hash, validated_at, authorized_until,"
            " finished_at, summary) VALUES (gen_random_uuid(), $1, $2, 'Old', 'FULL', 'FAST', $3,"
            " $4, '{}', 'x', now(), now(), $5, $6) RETURNING id",
            project,
            target,
            status,
            "ZAP_ERROR" if status in {"FAILED", "TIMEOUT"} else None,
            at,
            json.dumps({"partial": status != "COMPLETED"}),
        )
        for row in alerts:
            values = {
                "scan_id": scan,
                "plugin_id": XSS,
                "name": "XSS",
                "risk": "HIGH",
                "confidence": "MEDIUM",
                "url": f"{APP}/search?q=1",
                "method": "GET",
                "param": "q",
            } | row
            values = {"alert_ref": str(values["plugin_id"])} | values
            await db.execute(
                f"INSERT INTO scan_alerts ({', '.join(values)})"
                f" VALUES ({', '.join(f'${n + 1}' for n in range(len(values)))})",
                *values.values(),
            )
        return scan

    return add


@pytest.fixture
def link(app, client):
    async def run(scan: UUID) -> Linked:
        async with app.state.resources.database.sessions.begin() as session:
            return await link_scan(session, scan)

    return run


@pytest.fixture
def findings(client: httpx.AsyncClient, place):
    async def send(path: str = "/search", project=place["projectId"], status=200, **sent):
        token = bearer(service_token(projectId=project))
        if path in {"/search", "/stats"}:
            sent = {"targetIds": [place["targetId"]]} | sent
            response = await client.post(f"/api/v1/findings{path}", json=sent, headers=token)
        else:
            response = await client.get(f"/api/v1/findings{path}", params=sent, headers=token)
        assert response.status_code == status, response.text
        return response.json()["data"]

    return send


# From the results of a scan


async def test_a_scan_gives_its_findings(run_scan, findings, lab, db):
    await db.execute(
        "UPDATE zap_rules SET description = 'What it means', solution = 'What to do'"
        " WHERE plugin_id = 10038"
    )
    lab.alerts = [
        alert(PASSIVE_RULE, f"{LAB}/"),
        alert(PASSIVE_RULE, f"{LAB}/about", risk="Low"),
        alert(987, f"{LAB}/about?token={SECRET}", cweid="0", evidence=SECRET),
    ]
    scan = await run_scan()
    found = await findings()
    assert found["total"] == 2
    of_the_site, of_a_page = found["items"]
    assert of_the_site | {"id": "", "firstSeenAt": "", "lastSeenAt": ""} == {
        "id": "",
        "projectId": scan["projectId"],
        "targetId": scan["targetId"],
        "source": "ZAP",
        "pluginId": PASSIVE_RULE,
        "alertRef": "10038",
        "title": "Rule 10038",
        "severity": "MEDIUM",
        "confidence": "HIGH",
        "cweId": 693,
        "wascId": None,
        "url": LAB,
        "siteWide": True,
        "method": None,
        "param": None,
        "firstSeenAt": "",
        "lastSeenAt": "",
        "reviewState": "UNREVIEWED",
        "tracking": "NEW",
        "occurrenceCount": 2,
        "scanCount": 1,
        "resourceCount": 2,
        "analysisState": "NOT_ANALYSED",
        "analysisId": None,
        "aiVerdict": None,
    }
    assert of_the_site["firstSeenAt"] == of_the_site["lastSeenAt"] == scan["finishedAt"]
    # Nothing is invented for what ZAP and the catalog do not know.
    unknown = await findings(f"/{of_a_page['id']}")
    # What the agent did is only in the list: the page of a finding has all of its analyses.
    of_the_list = {"analysisState", "analysisId", "aiVerdict"}
    assert unknown | of_a_page == unknown | {name: of_a_page[name] for name in of_the_list}
    assert (unknown["cweId"], unknown["description"], unknown["referenceUrls"]) == (None, None, [])
    assert unknown["url"] == f"{LAB}/about?token"
    known = await findings(f"/{of_the_site['id']}")
    assert (known["description"], known["remediation"]) == ("What it means", "What to do")
    rows = await db.fetch("SELECT f::text AS content FROM findings f")
    assert not [row for row in rows if SECRET in row["content"]]


async def test_a_second_scan_sees_them_again(run_scan, findings, lab, data):
    lab.alerts = [alert(url=f"{LAB}/"), alert(987, f"{LAB}/about")]
    first = await run_scan(preset="FAST")
    lab.alerts = [alert(url=f"{LAB}/other")]
    second = await run_scan(preset="FAST")
    again, once = (await findings(sortBy="lastSeenAt"))["items"]
    assert (again["tracking"], again["scanCount"], again["occurrenceCount"]) == ("RECURRING", 2, 2)
    assert (again["firstSeenAt"], again["lastSeenAt"]) == (
        first["finishedAt"],
        second["finishedAt"],
    )
    # Its absence from the second scan proves nothing.
    assert (once["pluginId"], once["tracking"], once["reviewState"]) == (987, "NEW", "UNREVIEWED")
    assert once["lastSeenAt"] == first["finishedAt"]

    history = await findings(f"/{again['id']}/occurrences")
    assert history["total"] == 2
    assert [item["scan"]["id"] for item in history["items"]] == [second["id"], first["id"]]
    raw = (await data("GET", f"/{second['id']}/alerts"))["items"]
    assert history["items"][0] == {
        "alertId": raw[0]["id"],
        "scan": {
            "id": second["id"],
            "name": "Weekly",
            "type": "BASELINE",
            "status": "COMPLETED",
            "partial": False,
            "imported": False,
        },
        "seenAt": second["finishedAt"],
        "title": "Rule 10038",
        "severity": "MEDIUM",
        "confidence": "HIGH",
        "url": f"{LAB}/other",
        "method": "GET",
        "param": None,
    }


@pytest.mark.parametrize("wrong", [{"risk": "Critical"}, {"confidence": "Certain"}])
async def test_what_zap_does_not_say_is_not_guessed(run_scan, findings, lab, wrong):
    lab.alerts = [alert(**wrong)]
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert (await findings())["total"] == 0


@pytest.fixture
def broken(monkeypatch):
    """The database refuses, in the middle of the work."""
    works = linking.link_scan

    async def fail(session, scan_id):
        await works(session, scan_id)
        await session.execute(text("SELECT 1 / 0"))

    monkeypatch.setattr(linking, "link_scan", fail)
    return lambda: monkeypatch.setattr(linking, "link_scan", works)


async def test_a_failure_keeps_the_results_of_the_scan(run_scan, findings, data, link, broken):
    scan = await run_scan()
    assert scan["status"] == "COMPLETED"
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert (await findings())["total"] == 0
    # And it can be tried again.
    assert await link(scan["id"]) == Linked(created=1, occurrences=1)
    assert (await findings())["total"] == 1


async def test_a_failure_keeps_an_import(data, findings, link, broken):
    scan = await data("POST", "/import", body())
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert (await findings())["total"] == 0
    assert await link(scan["id"]) == Linked(created=1, occurrences=1)


async def test_the_task_that_comes_twice_changes_nothing(run_scan, findings, app):
    scan = await run_scan()
    before = await findings()
    await runner.run_scan(app.state.resources, UUID(scan["id"]))
    assert await findings() == before


# From a report


async def test_a_report_goes_through_the_same_way(data, findings):
    pages = reported(PASSIVE_RULE, instance(), instance(f"{APP}/b"))
    scan = await data("POST", "/import", body(pages, reported(XSS, instance(param="id"))))
    found = await findings()
    assert [(f["pluginId"], f["occurrenceCount"]) for f in found["items"]] == [
        (PASSIVE_RULE, 2),
        (XSS, 1),
    ]
    # The day of the report, not the day of the import.
    assert found["items"][0]["firstSeenAt"] == scan["finishedAt"] == "2026-12-25T10:00:00Z"
    assert scan["importedAt"] > scan["finishedAt"]
    [occurrence] = (await findings(f"/{found['items'][1]['id']}/occurrences"))["items"]
    assert occurrence["scan"]["imported"]


async def test_an_old_report_comes_after_a_recent_one(data, findings):
    for created in ("2026-06-01T00:00:00Z", "2026-01-01T00:00:00Z", "2026-03-01T00:00:00Z"):
        sent = body()
        sent["report"]["created"] = created
        await data("POST", "/import", sent)
    [finding] = (await findings())["items"]
    assert (finding["firstSeenAt"], finding["lastSeenAt"], finding["scanCount"]) == (
        "2026-01-01T00:00:00Z",
        "2026-06-01T00:00:00Z",
        3,
    )


@pytest.mark.parametrize(
    "created",
    [
        None,
        "",
        "yesterday",
        12,
        "12",
        "2026-01-01T00:00:00",
        "2999-01-01T00:00:00Z",
        "0001-01-01T00:00:00+14:00",
    ],
)
async def test_a_date_that_cannot_be_true_is_the_day_of_the_import(data, created):
    sent = body()
    sent["report"]["created"] = created
    scan = await data("POST", "/import", sent)
    assert scan["finishedAt"] == scan["importedAt"]


async def test_the_text_of_an_application_stays_text(data, findings):
    hostile = "<script>alert(1)</script>'; DROP TABLE findings; --"
    sent = reported(XSS, instance(param=hostile, evidence=hostile), alert=hostile, name=hostile)
    await data("POST", "/import", body(sent))
    [finding] = (await findings(search="DROP TABLE"))["items"]
    assert (finding["title"], finding["param"]) == (hostile, hostile)


# What is merged


async def test_linking_twice_changes_nothing(stored, link, findings, db):
    scan = await stored({}, {"url": f"{APP}/search?q=2"}, {"param": "sort"})
    alerts = await db.fetch("SELECT * FROM scan_alerts ORDER BY id")
    assert await link(scan) == Linked(created=2, occurrences=3)
    before = await findings()
    assert await link(scan) == Linked()
    assert await findings() == before
    # The alerts themselves are as ZAP gave them.
    assert await db.fetch("SELECT * FROM scan_alerts ORDER BY id") == alerts


async def test_two_targets_never_share_a_finding(stored, link, findings, place):
    other = {"target": str(uuid4()), "project": str(uuid4())}
    sibling = {"target": str(uuid4())}
    for where in ({}, other, sibling):
        assert await link(await stored({}, **where)) == Linked(created=1, occurrences=1)
    targets = [place["targetId"], other["target"], sibling["target"]]
    found = await findings(targetIds=targets)
    assert {f["targetId"] for f in found["items"]} == set(targets)
    assert [f["scanCount"] for f in found["items"]] == [1, 1, 1]


async def test_scans_at_the_same_time_make_one_finding(stored, link, findings):
    scans = [await stored({}, {"param": "sort"}) for _ in range(4)]
    # Each of them also comes twice.
    linked = await asyncio.gather(*(link(scan) for scan in scans * 2))
    assert sum(one.created for one in linked) == 2
    assert sum(one.occurrences for one in linked) == 8
    found = await findings()
    assert [(f["scanCount"], f["occurrenceCount"]) for f in found["items"]] == [(4, 4), (4, 4)]


async def test_the_database_refuses_a_duplicate(stored, link, db):
    await link(await stored({}))
    row = dict(await db.fetchrow("SELECT * FROM findings"))
    row["id"] = uuid4()
    places = ", ".join(f"${n + 1}" for n in range(len(row)))
    with pytest.raises(asyncpg.UniqueViolationError):
        await db.execute(
            f"INSERT INTO findings ({', '.join(row)}) VALUES ({places})", *row.values()
        )
    with pytest.raises(asyncpg.UniqueViolationError):
        await db.execute("INSERT INTO finding_occurrences SELECT * FROM finding_occurrences")


@pytest.mark.parametrize("order", [(0, 1, 2), (2, 1, 0), (1, 2, 0)])
async def test_the_most_serious_alert_speaks_for_the_finding(stored, link, findings, order):
    told = [
        {"risk": "LOW", "confidence": "CONFIRMED", "name": "A"},
        {"risk": "HIGH", "confidence": "LOW", "name": "B", "cwe_id": 79},
        {"risk": "HIGH", "confidence": "FALSE_POSITIVE", "name": "C", "cwe_id": 80},
    ]
    dates = (JANUARY, FEBRUARY, MARCH)
    for index in order:
        await link(await stored(told[index], at=dates[index]))
    [finding] = (await findings())["items"]
    assert [finding[k] for k in ("title", "severity", "confidence", "cweId")] == [
        *("B", "HIGH", "LOW", 79)
    ]
    assert finding["firstSeenAt"] == "2026-01-01T00:00:00Z"
    assert finding["lastSeenAt"] == "2026-03-01T00:00:00Z"
    assert finding["reviewState"] == "UNREVIEWED"


@pytest.mark.parametrize("status", ["FAILED", "CANCELLED", "TIMEOUT"])
async def test_an_unfinished_scan_counts_what_it_saw_and_nothing_more(
    stored, link, findings, status
):
    await link(await stored({}, {"param": "sort"}))
    await link(await stored({}, at=FEBRUARY, status=status))
    found = {f["param"]: f for f in (await findings())["items"]}
    assert (found["q"]["scanCount"], found["sort"]["scanCount"]) == (2, 1)
    assert {f["reviewState"] for f in found.values()} == {"UNREVIEWED"}
    latest = (await findings(f"/{found['q']['id']}/occurrences"))["items"][0]["scan"]
    assert latest["partial"]


# What is kept


async def test_a_scan_cannot_take_the_history_with_it(stored, link, db):
    scan = await stored({})
    await link(scan)
    with pytest.raises(asyncpg.ForeignKeyViolationError):
        await db.execute("DELETE FROM scans WHERE id = $1", scan)


async def test_a_permanent_deletion_erases_one_target(stored, link, findings, data, place):
    kept = str(uuid4())
    for target in (place["targetId"], kept):
        await link(await stored({}, target=target))
    assert await data("DELETE") == {"count": 1}
    found = await findings(targetIds=[place["targetId"], kept])
    assert [f["targetId"] for f in found["items"]] == [kept]
    # The rest of the project.
    assert await data("DELETE", target=None) == {"count": 1}
    assert (await findings(targetIds=[kept]))["total"] == 0


async def test_an_archived_scan_still_counts(run_scan, findings, data):
    scan = await run_scan()
    await data("POST", f"/{scan['id']}/archive")
    assert (await findings())["total"] == 1


# What is told


@pytest.fixture
async def mixed(stored, link):
    first = await stored(
        {"cwe_id": 79},
        {"plugin_id": 10038, "name": "CSP", "risk": "MEDIUM", "confidence": "HIGH", "param": None},
        {"plugin_id": 10109, "name": "Modern", "risk": "INFORMATIONAL", "confidence": "LOW"},
    )
    second = await stored({"cwe_id": 79}, {"param": "50%_off", "risk": "LOW"}, at=MARCH)
    for scan in (first, second):
        await link(scan)
    return first, second


@pytest.mark.parametrize(
    ("query", "titles"),
    [
        ({}, ["XSS", "CSP", "XSS", "Modern"]),
        ({"sortOrder": "asc"}, ["Modern", "XSS", "CSP", "XSS"]),
        ({"sortBy": "title", "sortOrder": "asc"}, ["CSP", "Modern", "XSS", "XSS"]),
        ({"sortBy": "firstSeenAt", "limit": 1}, ["XSS"]),
        ({"page": 2, "limit": 3}, ["Modern"]),
        ({"severities": ["HIGH", "MEDIUM"]}, ["XSS", "CSP"]),
        ({"confidences": ["LOW"]}, ["Modern"]),
        ({"cweId": 79}, ["XSS"]),
        ({"source": "ZAP", "search": " cSp "}, ["CSP"]),
        ({"search": "%_"}, ["XSS"]),
        ({"search": "/search"}, ["XSS", "XSS"]),
        ({"firstSeenFrom": "2026-02-01T00:00:00Z"}, ["XSS"]),
        ({"firstSeenTo": "2026-01-01T00:00:00Z"}, ["XSS", "CSP", "Modern"]),
        ({"lastSeenFrom": "2026-03-01T00:00:00Z"}, ["XSS", "XSS"]),
        ({"lastSeenTo": "2026-02-01T00:00:00Z"}, ["CSP", "Modern"]),
        ({"targetIds": []}, []),
        ({"targetIds": [str(uuid4())]}, []),
    ],
)
async def test_search(mixed, findings, query, titles):
    found = await findings(**query)
    assert [f["title"] for f in found["items"]] == titles
    if not {"limit", "page"} & set(query):
        assert found["total"] == len(titles)


async def test_the_findings_of_a_scan(mixed, findings):
    first, second = mixed
    assert (await findings(scanId=str(first)))["total"] == 3
    assert (await findings(scanId=str(second)))["total"] == 2
    # Its findings are still only those of the targets that were asked for.
    assert (await findings(scanId=str(first), targetIds=[str(uuid4())]))["total"] == 0


async def test_the_statistics(mixed, findings):
    everything = {
        "total": 4,
        "severities": {"high": 1, "medium": 1, "low": 1, "informational": 1},
        "confidences": {"falsePositive": 0, "low": 1, "medium": 2, "high": 1, "confirmed": 0},
        "new": 3,
        "recurring": 1,
    }
    assert await findings("/stats") == everything
    high = await findings("/stats", severities=["HIGH"])
    assert (high["total"], high["new"], high["recurring"]) == (1, 0, 1)
    elsewhere = await findings("/stats", targetIds=[str(uuid4())])
    assert (elsewhere["total"], elsewhere["severities"]["high"]) == (0, 0)


@pytest.mark.parametrize(
    "wrong",
    [
        {"severities": ["CRITICAL"]},
        {"confidences": ["TRUE_POSITIVE"]},
        {"source": "BURP"},
        {"sortBy": "fingerprint"},
        {"limit": 101},
        {"page": 0},
        {"cweId": 0},
        {"scanId": "1"},
        {"firstSeenFrom": "2026-01-01T00:00:00"},
        {"search": "x" * 201},
        {"other": 1},
    ],
)
async def test_an_unknown_filter_is_refused(findings, wrong):
    await findings(status=400, **wrong)


async def test_the_occurrences_of_another_project_do_not_exist(mixed, findings):
    [finding] = (await findings(cweId=79))["items"]
    path = f"/{finding['id']}/occurrences"
    assert len((await findings(path, limit=1, page=2))["items"]) == 1
    await findings(path, project=str(uuid4()), status=404)
    await findings(path, project=None, status=400)
    await findings(f"/{uuid4()}", status=404)
    await findings(f"/{uuid4()}/occurrences", status=404)


async def test_nobody_reads_without_a_service_token(client):
    for method, path in (
        ("POST", "/search"),
        ("POST", "/stats"),
        ("GET", f"/{uuid4()}"),
        ("GET", f"/{uuid4()}/occurrences"),
    ):
        assert (await client.request(method, f"/api/v1/findings{path}")).status_code == 401
