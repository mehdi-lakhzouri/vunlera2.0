import asyncio
from uuid import uuid4

import asyncpg
import pytest
from sqlalchemy import event

from tests.integration.zap.conftest import ACTOR, DEAD
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZAP_KEY, active_rule, add_on, policy_rule

NAMES = "/JSON/ascan/view/scanPolicyNames/"
SCANNERS = "/JSON/ascan/view/scanners/"
ALL = ["API", "Default Policy", "Team"]


@pytest.fixture(autouse=True)
async def _empty(db):
    await db.execute("DELETE FROM zap_scan_policies")
    await db.execute("DELETE FROM zap_rules")


@pytest.fixture
async def ready(configure, data, zap, docs):
    """A ZAP whose rules are in the catalog."""
    zap.add_ons.append(add_on("scanpolicies"))
    await configure(timeoutSeconds=1)
    assert (await data("POST", "rules/sync"))["status"] == "SUCCEEDED"
    zap.requests.clear()


@pytest.fixture
def sync(ready, data):
    async def run():
        return await data("POST", "policies/sync")

    return run


@pytest.fixture
def policies(data):
    async def read(query=""):
        page = await data("GET", f"policies?limit=100&{query}")
        assert page["total"] == len(page["items"])
        return {item["name"]: item for item in page["items"]}

    return read


@pytest.fixture
def compatibility(policies, data):
    async def read(name):
        return await data("GET", f"policies/{(await policies())[name]['id']}/compatibility")

    return read


async def snapshot(db):
    return [dict(row) for row in await db.fetch("SELECT * FROM zap_scan_policies ORDER BY name")]


def counts(state):
    return state["added"], state["modified"], state["unavailable"]


async def test_the_first_synchronization(sync, policies, data, zap):
    assert (await data("GET", "policies/sync-status"))["status"] is None
    state = await sync()
    assert (state["status"], state["message"], state["zapVersion"]) == ("SUCCEEDED", None, "2.17.1")
    assert counts(state) == (3, 0, 0)
    assert state["lastAttemptAt"] == state["lastSuccessAt"]
    assert await data("GET", "policies/sync-status") == state

    found = await policies()
    assert list(found) == ALL
    assert {item["status"] for item in found.values()} == {"AVAILABLE"}
    assert [(item["enabledRules"], item["disabledRules"]) for item in found.values()] == [
        (1, 1),
        (2, 0),
        (1, 1),
    ]
    assert [(item["source"], item["sourceName"]) for item in found.values()] == [
        ("ADD_ON", "scanpolicies"),
        ("ADD_ON", "scanpolicies"),
        ("UNKNOWN", None),
    ]
    assert "APIs" in found["API"]["description"]
    assert found["Team"]["description"] is None

    paths = [path for path, _ in zap.requests]
    assert not any("/action/" in path for path in paths)
    assert sum(path.startswith(f"{SCANNERS}?") for path in paths) == 3
    assert ZAP_KEY not in str(paths)


async def test_one_policy_and_its_rules(sync, policies, data, call, db):
    await sync()
    listed = (await policies())["API"]
    detail = await data("GET", f"policies/{listed['id']}")
    assert detail | listed == detail
    assert (detail["available"], detail["unavailableAt"]) == (True, None)
    assert len(detail["configurationHash"]) == 64

    page = await data("GET", f"policies/{listed['id']}/rules")
    assert page["total"] == 2
    xss, script = page["items"]
    alert = await db.fetchrow("SELECT id, name FROM zap_rules WHERE alert_ref = '40012'")
    assert xss == {
        "pluginId": 40012,
        "enabled": True,
        "attackStrength": "HIGH",
        "alertThreshold": "DEFAULT",
        "dependencies": [],
        "dependenciesAvailable": True,
        "available": True,
        "name": "Cross Site Scripting (Reflected)",
        "maturity": "release",
        "addOnId": "ascanrules",
        "alerts": [
            {
                "id": str(alert["id"]),
                "alertRef": "40012",
                "name": alert["name"],
                "risk": "HIGH",
                "cweId": 79,
            }
        ],
    }
    assert (script["pluginId"], script["enabled"], script["alertThreshold"]) == (
        50000,
        False,
        "OFF",
    )
    # Only the settings of the rules are stored, not what the other catalog knows.
    stored = (await snapshot(db))[0]["rules_config"]
    assert "Scripting" not in stored
    assert "cwe" not in stored

    for path in ("", "/rules", "/compatibility"):
        assert (await call("GET", f"policies/{uuid4()}{path}")).status_code == 404
        assert (await call("GET", f"policies/API{path}")).status_code == 400


async def test_a_second_synchronization_changes_nothing(sync, db, zap):
    await sync()
    before = await snapshot(db)
    # ZAP answers in no particular order.
    zap.policies = {name: rules[::-1] for name, rules in reversed(zap.policies.items())}
    assert counts(await sync()) == (0, 0, 0)
    after = await snapshot(db)
    for one, other in zip(before, after, strict=True):
        assert one.pop("last_synced_at") < other.pop("last_synced_at")
    assert before == after


async def test_changes_are_found(sync, policies, db, zap):
    await sync()
    before = {row["name"]: row for row in await snapshot(db)}
    team = zap.policies.pop("Team")
    zap.policies["API"][1] = policy_rule(50000)
    zap.policies["New"] = [policy_rule(40012), policy_rule(50000)]
    assert counts(await sync()) == (1, 1, 1)

    after = {row["name"]: row for row in await snapshot(db)}
    assert {name: after[name]["id"] for name in ALL} == {name: before[name]["id"] for name in ALL}
    assert after["API"]["configuration_hash"] != before["API"]["configuration_hash"]
    assert after["API"]["updated_at"] > before["API"]["updated_at"]
    assert after["Default Policy"]["updated_at"] == before["Default Policy"]["updated_at"]
    assert after["Team"]["available"] is False
    assert after["Team"]["rules_config"] == before["Team"]["rules_config"]
    assert after["Team"]["last_synced_at"] == before["Team"]["last_synced_at"]
    assert list(await policies("status=UNAVAILABLE")) == ["Team"]
    assert counts(await sync()) == (0, 0, 0)

    zap.policies["Team"] = team
    assert counts(await sync()) == (0, 1, 0)
    assert (await policies())["Team"]["status"] == "AVAILABLE"


@pytest.mark.parametrize(
    ("path", "fault", "message"),
    [
        (NAMES, {"close": True}, "refused the API key"),
        (NAMES, {"body": '{"scanPolicyNames": []}'}, "scan policies cannot be read"),
        (SCANNERS, {"status": 500}, "status 500"),
        (SCANNERS, {"delay": 1.5}, "in time"),
        (SCANNERS, {"body": '{"scanners": []}'}, "rules of a scan policy"),
        (SCANNERS, {"body": '{"scanners": [{"id": "1"}]}'}, "rules of a scan policy"),
    ],
)
async def test_a_failure_of_zap_changes_nothing(sync, data, db, zap, path, fault, message):
    first = await sync()
    before = await snapshot(db)
    zap.policies = {"New": [policy_rule(1)]}
    zap.faults[path] = fault
    state = await sync()
    assert state["status"] == "FAILED"
    assert message in state["message"]
    assert zap.url not in state["message"]
    assert state["lastAttemptAt"] > state["lastSuccessAt"] == first["lastSuccessAt"]
    assert counts(state) == counts(first)
    assert await snapshot(db) == before
    assert await data("GET", "policies/sync-status") == state

    zap.faults.clear()
    assert counts(await sync()) == (1, 0, 3)


async def test_a_policy_deleted_meanwhile_changes_nothing(sync, db, zap):
    await sync()
    before = await snapshot(db)
    zap.faults[NAMES] = {"body": '{"scanPolicyNames": ["API", "Just deleted"]}'}
    assert (await sync())["status"] == "FAILED"
    assert await snapshot(db) == before


async def test_a_failed_write_is_undone(sync, call, client, db, zap):
    await sync()
    before = await snapshot(db)
    state = await db.fetchrow("SELECT * FROM zap_settings")
    zap.policies["API"][1] = policy_rule(50000)
    engine = client._transport.app.state.resources.database.engine

    def fail(_connection, _cursor, statement, *_):
        if statement.startswith("UPDATE zap_settings"):
            raise RuntimeError("lost")

    event.listen(engine.sync_engine, "before_cursor_execute", fail)
    assert (await call("POST", "policies/sync")).status_code == 500
    assert await snapshot(db) == before
    assert await db.fetchrow("SELECT * FROM zap_settings") == state


async def test_nothing_starts_without_a_usable_zap(call, configure, data, zap, docs):
    assert (await call("POST", "policies/sync")).status_code == 404
    await configure()
    zap.requests.clear()
    response = await call("POST", "policies/sync")
    assert response.status_code == 409
    assert "rules" in response.json()["error"]["message"]
    await data("POST", "disable")
    assert (await call("POST", "policies/sync")).status_code == 409
    assert zap.requests == []


async def test_only_one_runs_at_a_time(sync, call, zap, db):
    zap.faults[NAMES] = {"delay": 0.5}
    responses = await asyncio.gather(*(call("POST", "policies/sync") for _ in range(3)))
    assert sorted(response.status_code for response in responses) == [200, 409, 409]
    assert len(await snapshot(db)) == 3
    assert (await call("POST", "policies/sync")).status_code == 200


async def test_the_result_of_other_settings_is_dropped(ready, call, data, zap, db):
    zap.faults[NAMES] = {"delay": 0.5}
    running = asyncio.create_task(call("POST", "policies/sync"))
    await asyncio.sleep(0.2)
    await data("PUT", "settings/api-key", {"apiKey": "another-key"})
    assert (await running).status_code == 409
    assert await snapshot(db) == []
    assert (await data("GET", "policies/sync-status"))["status"] is None


async def test_another_zap_makes_the_policies_stale(
    sync, configure, data, call, policies, compatibility
):
    await sync()
    await configure(baseUrl=DEAD)
    assert set((await data("GET", "policies/sync-status")).values()) == {None}
    assert {item["status"] for item in (await policies()).values()} == {"STALE"}
    state = await compatibility("API")
    assert (state["staleReasons"], state["policiesSyncedAt"]) == (["INSTANCE_CHANGED"], None)
    # Its rules come first.
    assert (await call("POST", "policies/sync")).status_code == 409


async def test_an_upgraded_zap_makes_the_policies_stale(sync, data, zap, policies, compatibility):
    await sync()
    await data("POST", "check")
    assert (await policies())["API"]["status"] == "AVAILABLE"
    zap.version = "2.18.0"
    zap.add_ons[0]["version"] = "2.0.0"
    await data("POST", "check")
    state = await compatibility("API")
    assert state["status"] == "STALE"
    assert state["staleReasons"] == ["VERSION_CHANGED", "ADD_ONS_CHANGED"]
    assert state["zapVersion"] == "2.17.1"
    assert counts(await sync()) == (0, 0, 0)
    assert (await compatibility("API"))["status"] == "AVAILABLE"


async def test_a_rule_that_zap_lost(sync, data, zap, policies, compatibility):
    await sync()
    zap.active_rules = zap.active_rules[:1]
    await data("POST", "rules/sync")
    state = await compatibility("Team")
    assert (state["status"], state["compatible"]) == ("INCOMPATIBLE", False)
    assert state["missingRules"] == [{"pluginId": 50000, "enabled": True, "reason": "UNAVAILABLE"}]
    found = await policies()
    # There, the rule is disabled.
    assert (found["API"]["status"], found["API"]["missingRules"]) == ("AVAILABLE", 1)
    rules = await data("GET", f"policies/{found['API']['id']}/rules?available=false")
    assert [rule["pluginId"] for rule in rules["items"]] == [50000]


async def test_a_rule_that_the_catalog_never_had(sync, zap, data, policies, compatibility):
    zap.policies["API"].append(policy_rule(0))
    zap.policies["Team"][1] = policy_rule(
        50000, depends_on=(40012,), allDependenciesAvailable="false"
    )
    await sync()
    state = await compatibility("API")
    assert state["status"] == "INCOMPATIBLE"
    assert state["missingRules"] == [{"pluginId": 0, "enabled": True, "reason": "NOT_IN_CATALOG"}]
    rules = await data("GET", f"policies/{state['policyId']}/rules?search=0&available=false")
    assert [(rule["pluginId"], rule["name"], rule["alerts"]) for rule in rules["items"]] == [
        (0, None, [])
    ]
    state = await compatibility("Team")
    assert state["unmetDependencies"] == [{"pluginId": 50000, "dependencies": [40012]}]
    assert state["status"] == "INCOMPATIBLE"

    # A rule found since then: the policies must be read again.
    zap.active_rules += [active_rule(0, "Directory Browsing"), active_rule(1, "New")]
    await data("POST", "rules/sync")
    state = await compatibility("API")
    assert (state["staleReasons"], state["unlistedRules"]) == (["RULES_CHANGED"], [1])
    assert state["missingRules"] == []


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("search=%20api%20", ["API"]),
        ("search=INSTALLED", ["Default Policy"]),
        ("search=%25", []),
        ("source=UNKNOWN", ["Team"]),
        ("source=ADD_ON&search=policy", ["API", "Default Policy"]),
        ("status=AVAILABLE", ALL),
        ("status=STALE", []),
    ],
)
async def test_search_and_filters(sync, policies, query, expected):
    await sync()
    assert list(await policies(query)) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("enabled=true", [40012]),
        ("enabled=false", [50000]),
        ("risk=HIGH", [40012]),
        ("risk=LOW", []),
        ("search=scripting", [40012]),
        ("search=5000", [50000]),
        ("available=true&page=2&limit=1", [50000]),
    ],
)
async def test_filters_of_the_rules(sync, policies, data, query, expected):
    await sync()
    page = await data("GET", f"policies/{(await policies())['API']['id']}/rules?{query}")
    assert [rule["pluginId"] for rule in page["items"]] == expected


async def test_pages(sync, data):
    await sync()
    pages = [await data("GET", f"policies?limit=2&page={number}") for number in (1, 2, 3)]
    assert [[i["name"] for i in p["items"]] for p in pages] == [ALL[:2], ALL[2:], []]
    assert {page["total"] for page in pages} == {3}


@pytest.mark.parametrize("query", ["source=x", "status=x", "page=0", "limit=101", "sort=name"])
async def test_an_invalid_filter_is_refused(call, query):
    assert (await call("GET", f"policies?{query}")).status_code == 400
    assert (await call("GET", f"policies/{uuid4()}/rules?{query}")).status_code == 400


async def test_statistics(sync, data, zap):
    empty = await data("GET", "policies/stats")
    assert empty["total"] == sum(entry["count"] for entry in empty["byStatus"]) == 0
    await sync()
    del zap.policies["Team"]
    await sync()
    assert await data("GET", "policies/stats") == {
        "total": 3,
        "byStatus": [
            {"status": "AVAILABLE", "count": 2},
            {"status": "UNAVAILABLE", "count": 1},
            {"status": "STALE", "count": 0},
            {"status": "INCOMPATIBLE", "count": 0},
        ],
        "bySource": [
            {"source": "ADD_ON", "count": 2},
            {"source": "DOCKER_IMAGE", "count": 0},
            {"source": "UNKNOWN", "count": 1},
        ],
    }


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", ""),
        ("GET", "/stats"),
        ("GET", "/sync-status"),
        ("POST", "/sync"),
        ("GET", f"/{ACTOR}"),
        ("GET", f"/{ACTOR}/rules"),
        ("GET", f"/{ACTOR}/compatibility"),
    ],
)
async def test_a_service_token_is_required(client, method, path):
    url = f"/api/v1/zap/policies{path}"
    assert (await client.request(method, url)).status_code == 401
    wrong = bearer(service_token(aud="another-service"))
    assert (await client.request(method, url, headers=wrong)).status_code == 401


async def test_the_table_protects_itself(sync, db):
    await sync()
    with pytest.raises(asyncpg.UniqueViolationError):
        await db.execute("UPDATE zap_scan_policies SET name = 'API' WHERE name = 'Team'")
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute("UPDATE zap_scan_policies SET source_name = 'x' WHERE name = 'Team'")
    with pytest.raises(asyncpg.PostgresError):
        await db.execute("UPDATE zap_scan_policies SET available = false")
