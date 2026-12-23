import asyncio
from uuid import uuid4

import asyncpg
import pytest
from sqlalchemy import event

from app.integrations.zap.rules import documentation
from tests.integration.zap.conftest import ACTOR, DEAD
from tests.support.documentation_stub import VERSION, documentation_stub, page
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZAP_KEY, active_rule

PASSIVE = "/JSON/pscan/view/scanners/"
ACTIVE = "/JSON/ascan/view/scanners/"
ALL = ["10038-1", "10038-2", "10038-10", "40012", "50000"]


@pytest.fixture
def docs(monkeypatch):
    with documentation_stub() as running:
        monkeypatch.setattr(documentation, "_API", f"{running.url}/api")
        monkeypatch.setattr(documentation, "_FILES", f"{running.url}/files")
        yield running


@pytest.fixture(autouse=True)
async def _empty(db):
    await db.execute("DELETE FROM zap_rules")


@pytest.fixture
def sync(configure, data, docs):
    async def run():
        if not (await data("GET", "settings"))["configured"]:
            await configure(timeoutSeconds=1)
        return await data("POST", "rules/sync")

    return run


@pytest.fixture
def rules(data):
    async def read(query=""):
        page = await data("GET", f"rules?limit=100&{query}")
        assert page["total"] == len(page["items"])
        return {item["alertRef"]: item for item in page["items"]}

    return read


async def snapshot(db):
    return [dict(row) for row in await db.fetch("SELECT * FROM zap_rules ORDER BY alert_ref")]


def counts(state):
    return state["added"], state["modified"], state["unavailable"]


async def test_the_first_synchronization(sync, rules, data, zap, docs):
    assert (await data("GET", "rules/sync-status"))["status"] is None
    state = await sync()
    assert state["status"] == "SUCCEEDED"
    assert state["message"] is None
    assert counts(state) == (5, 0, 0)
    assert (state["zapVersion"], state["documentationVersion"]) == ("2.17.1", VERSION)
    assert state["lastAttemptAt"] == state["lastSuccessAt"]
    assert await data("GET", "rules/sync-status") == state

    found = await rules()
    # 10038-2 comes before 10038-10.
    assert list(found) == ALL
    assert {found[ref]["pluginId"] for ref in ALL[:3]} == {10038}
    assert [found[ref]["risk"] for ref in ALL] == ["MEDIUM", "LOW", "INFORMATIONAL", "HIGH", None]
    assert [found[ref]["ruleType"] for ref in ALL] == ["PASSIVE"] * 3 + ["ACTIVE"] * 2
    assert "description" not in found["40012"]

    # Only what is needed was asked, of ZAP as of GitHub.
    assert {path for path, _ in zap.requests if "scanners" in path} == {ACTIVE, PASSIVE}
    assert not any("/action/" in path for path, _ in zap.requests)
    assert docs.read == {f"{ref}.md": 1 for ref in ALL[:4]}
    assert ZAP_KEY not in str(docs.requests)
    assert "zap-rules-catalog" in str(docs.requests)


async def test_one_rule(sync, rules, data, call):
    await sync()
    found = await rules()
    detail = await data("GET", f"rules/{found['10038-2']['id']}")
    assert detail | found["10038-2"] == detail
    expected = {
        "pluginId": 10038,
        "alertRef": "10038-2",
        "pluginName": "Content Security Policy (CSP) Header Not Set",
        "name": "Obsolete CSP Header",
        "description": "What it is.",
        "solution": "Fix it.",
        "cweId": 693,
        "wascId": 15,
        "maturity": "release",
        "addOnId": "pscanrules",
        "addOnVersion": "1.0.0",
        "documentationUrl": "https://www.zaproxy.org/docs/alerts/10038-2/",
        "documentationVersion": VERSION,
        "zapVersion": "2.17.1",
        "available": True,
        "unavailableAt": None,
    }
    assert {name: detail[name] for name in expected} == expected

    undocumented = await data("GET", f"rules/{found['50000']['id']}")
    assert undocumented["name"] == "Script Active Scan Rules"
    assert undocumented["documentationUrl"] is undocumented["description"] is None

    assert (await call("GET", f"rules/{uuid4()}")).status_code == 404
    assert (await call("GET", "rules/10038")).status_code == 400


async def test_a_rule_can_be_number_zero(sync, rules, zap, docs):
    zap.active_rules.append(active_rule(0, "Directory Browsing", 548, 48))
    docs.files["0"] = page("Directory Browsing", add_on="ascanrules", cwe=548)
    assert (await sync())["status"] == "SUCCEEDED"
    assert (await rules("cwe=548"))["0"]["pluginId"] == 0


async def test_a_second_synchronization_changes_nothing(sync, db):
    await sync()
    before = await snapshot(db)
    assert counts(await sync()) == (0, 0, 0)
    after = await snapshot(db)
    for one, other in zip(before, after, strict=True):
        assert one.pop("last_synced_at") < other.pop("last_synced_at")
    assert before == after


async def test_changes_are_found(sync, rules, db, zap, docs):
    await sync()
    before = {row["alert_ref"]: row for row in await snapshot(db)}

    zap.active_rules = [zap.active_rules[0], active_rule(40018, "SQL Injection", 89, 19)]
    docs.version = "b" * 40
    docs.files["10038-1"] = page("CSP Header Not Set", risk="High")
    del docs.files["10038-10"]
    assert counts(await sync()) == (1, 1, 2)

    after = {row["alert_ref"]: row for row in await snapshot(db)}
    # Nothing is deleted, and an alert keeps its identifier.
    assert {ref: row["id"] for ref, row in after.items() if ref != "40018"} == {
        ref: row["id"] for ref, row in before.items()
    }
    assert after["10038-1"]["risk"] == "HIGH"
    assert after["10038-1"]["updated_at"] > before["10038-1"]["updated_at"]
    # A new version of the documentation is not a change of every rule.
    assert after["40012"]["updated_at"] == before["40012"]["updated_at"]
    assert after["40012"]["documentation_version"] == "b" * 40
    assert after["40018"]["cwe_id"] == 89
    assert set(await rules("available=false")) == {"50000", "10038-10"}
    assert (await sync())["unavailable"] == 0

    zap.active_rules.append(active_rule(50000, "Script Active Scan Rules"))
    assert counts(await sync()) == (0, 1, 0)
    assert (await rules())["50000"]["available"] is True


@pytest.mark.parametrize(
    ("fault", "message"),
    [
        ({"close": True}, "refused the API key"),
        ({"status": 500}, "status 500"),
        ({"delay": 1.5}, "in time"),
        ({"body": '{"scanners": []}'}, "passive scan rules cannot be read"),
        ({"body": '{"scanners": [{"id": "x", "name": "y"}]}'}, "passive scan rules"),
    ],
)
async def test_a_failure_of_zap_changes_nothing(sync, data, db, zap, docs, fault, message):
    first = await sync()
    before = await snapshot(db)
    # The active rules were already read: they must not be written alone.
    zap.active_rules = [active_rule(1, "New")]
    zap.faults[PASSIVE] = fault
    state = await sync()
    assert state["status"] == "FAILED"
    assert message in state["message"]
    assert zap.url not in state["message"]
    assert state["lastAttemptAt"] > state["lastSuccessAt"] == first["lastSuccessAt"]
    assert counts(state) == counts(first)
    assert await snapshot(db) == before
    assert await data("GET", "rules/sync-status") == state

    zap.faults.clear()
    assert (await sync())["status"] == "SUCCEEDED"


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda docs: docs.faults.update({"/commits": [403]}), "Try again in an hour"),
        (lambda docs: docs.faults.update({"40012.md": [429]}), "Try again in an hour"),
        (lambda docs: docs.faults.update({"/trees/": [500, 500]}), "cannot be downloaded"),
        (lambda docs: docs.faults.update({"40012.md": [404]}), "cannot be downloaded"),
        (lambda docs: docs.faults.update({"/commits": [302]}), "cannot be downloaded"),
        (lambda docs: docs.files.update({"40012": "<html>"}), "documentation of 40012"),
        (lambda docs: docs.files.update({"40012": "x" * 200_000}), "too large"),
        (lambda docs: setattr(docs, "truncated", True), "incomplete"),
        (lambda docs: docs.files.clear(), "as expected"),
        (lambda docs: setattr(docs, "version", "main"), "as expected"),
    ],
)
async def test_a_failure_of_the_documentation_changes_nothing(sync, db, zap, docs, change, message):
    await sync()
    before = await snapshot(db)
    zap.passive_rules = [zap.passive_rules[0], active_rule(10020, "New")]
    change(docs)
    state = await sync()
    assert (state["status"], state["documentationVersion"]) == ("FAILED", VERSION)
    assert message in state["message"]
    assert await snapshot(db) == before


async def test_one_lost_answer_is_asked_again(sync, docs):
    docs.faults["40012.md"] = [502]
    assert (await sync())["status"] == "SUCCEEDED"
    assert docs.read["40012.md"] == 2


async def test_a_failed_write_is_undone(sync, call, client, db):
    await sync()
    before = await snapshot(db)
    state = await db.fetchrow("SELECT * FROM zap_settings")
    await db.execute("UPDATE zap_rules SET risk = 'LOW' WHERE alert_ref = '10038-1'")
    changed = await snapshot(db)
    app = client._transport.app
    engine = app.state.resources.database.engine

    def fail(_connection, _cursor, statement, *_):
        if statement.startswith("UPDATE zap_settings"):
            raise RuntimeError("lost")

    event.listen(engine.sync_engine, "before_cursor_execute", fail)
    assert (await call("POST", "rules/sync")).status_code == 500
    assert await snapshot(db) == changed != before
    assert await db.fetchrow("SELECT * FROM zap_settings") == state


async def test_nothing_starts_without_a_usable_zap(call, configure, data, zap, docs):
    assert (await call("POST", "rules/sync")).status_code == 404
    await configure()
    await data("POST", "disable")
    zap.requests.clear()
    assert (await call("POST", "rules/sync")).status_code == 409
    assert zap.requests == docs.requests == []


async def test_only_one_runs_at_a_time(sync, call, zap, db):
    await sync()
    zap.faults[PASSIVE] = {"delay": 0.5}
    responses = await asyncio.gather(*(call("POST", "rules/sync") for _ in range(3)))
    assert sorted(response.status_code for response in responses) == [200, 409, 409]
    assert len(await snapshot(db)) == len(ALL)
    assert (await call("POST", "rules/sync")).status_code == 200


async def test_the_result_of_other_settings_is_dropped(sync, call, configure, data, zap, db):
    await configure()
    zap.faults[PASSIVE] = {"delay": 0.5}
    running = asyncio.create_task(call("POST", "rules/sync"))
    await asyncio.sleep(0.2)
    await data("PUT", "settings/api-key", {"apiKey": "another-key"})
    assert (await running).status_code == 409
    assert await snapshot(db) == []
    assert (await data("GET", "rules/sync-status"))["status"] is None


async def test_another_zap_forgets_the_state_and_keeps_the_rules(sync, configure, data, rules):
    await sync()
    await configure(baseUrl=DEAD)
    state = await data("GET", "rules/sync-status")
    assert set(state.values()) == {None}
    assert len(await rules()) == len(ALL)
    assert (await sync())["status"] == "FAILED"
    assert len(await rules()) == len(ALL)


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("type=ACTIVE", ["40012", "50000"]),
        ("risk=LOW", ["10038-2"]),
        ("cwe=79", ["40012"]),
        ("addOn=pscanrules", ALL[:3]),
        ("available=true", ALL),
        ("available=false", []),
        ("search=obsolete", ["10038-2"]),
        ("search=10038-", ALL[:3]),
        ("search=%20csp%20", ALL[:3]),
        # The name of the rule counts as well as that of the alert.
        ("search=content%20security", ALL[:3]),
        ("search=%25", []),
        ("search=_", []),
        ("type=PASSIVE&risk=MEDIUM&cwe=693", ["10038-1"]),
        ("type=ACTIVE&risk=LOW", []),
    ],
)
async def test_search_and_filters(sync, rules, query, expected):
    await sync()
    assert list(await rules(query)) == expected


async def test_pages(sync, data):
    await sync()
    pages = [await data("GET", f"rules?limit=2&page={number}") for number in (1, 2, 3, 4)]
    assert [[i["alertRef"] for i in p["items"]] for p in pages] == [ALL[:2], ALL[2:4], ALL[4:], []]
    assert {page["total"] for page in pages} == {5}


@pytest.mark.parametrize(
    "query",
    [
        "type=x",
        "risk=x",
        "cwe=0",
        "available=x",
        "page=0",
        "limit=101",
        "sort=name",
        "cwe=99999999999",
    ],
)
async def test_an_invalid_filter_is_refused(call, query):
    assert (await call("GET", f"rules?{query}")).status_code == 400


async def test_statistics(sync, data, zap):
    empty = await data("GET", "rules/stats")
    assert (empty["total"], empty["byType"]) == (0, [])
    await sync()
    zap.active_rules = zap.active_rules[:1]
    await sync()
    assert await data("GET", "rules/stats") == {
        "total": 5,
        "available": 4,
        "unavailable": 1,
        "plugins": 2,
        "undocumented": 0,
        "byType": [{"type": "PASSIVE", "count": 3}, {"type": "ACTIVE", "count": 1}],
        "byRisk": [
            {"risk": "HIGH", "count": 1},
            {"risk": "MEDIUM", "count": 1},
            {"risk": "LOW", "count": 1},
            {"risk": "INFORMATIONAL", "count": 1},
        ],
        "byAddOn": [{"addOnId": "pscanrules", "count": 3}, {"addOnId": "ascanrules", "count": 1}],
    }


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", ""),
        ("GET", "/stats"),
        ("GET", "/sync-status"),
        ("POST", "/sync"),
        ("GET", f"/{ACTOR}"),
    ],
)
async def test_a_service_token_is_required(client, method, path):
    url = f"/api/v1/zap/rules{path}"
    assert (await client.request(method, url)).status_code == 401
    wrong = bearer(service_token(aud="another-service"))
    assert (await client.request(method, url, headers=wrong)).status_code == 401


async def test_the_table_refuses_a_duplicate_or_a_foreign_reference(sync, db):
    await sync()
    copy = (
        "INSERT INTO zap_rules (plugin_id, alert_ref, rule_type, plugin_name, name, zap_version,"
        " last_synced_at, created_at, updated_at)"
        " SELECT plugin_id, {}, rule_type, plugin_name, name, zap_version, now(), now(), now()"
        " FROM zap_rules WHERE alert_ref = '40012'"
    )
    with pytest.raises(asyncpg.UniqueViolationError):
        await db.execute(copy.format("alert_ref"))
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute(copy.format("'10038-9'"))
