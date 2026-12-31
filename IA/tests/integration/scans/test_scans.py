"""Preparing, checking and validating scans. ZAP is never called: its address is dead."""

from uuid import UUID, uuid4

import asyncpg
import pytest

from app.modules.validation.enums import Blocker
from tests.integration.scans.conftest import (
    ACTIVE_RULE,
    ACTOR,
    PASSIVE_RULE,
    SCOPE,
    scan_body,
)
from tests.support.zap_stub import policy_rule


def fields(response) -> list[str]:
    assert response.status_code == 400, response.text
    return [detail["field"] for detail in response.json()["error"]["details"]]


async def issues(data, **choices) -> list[str]:
    preview = await data("POST", "/preview", {"type": "BASELINE", "scope": SCOPE} | choices)
    return [issue["field"] for issue in preview["issues"]]


async def test_the_options_come_from_the_server(data):
    options = await data("GET", "/options")
    assert [t["type"] for t in options["types"]] == ["DISCOVERY", "BASELINE", "ACTIVE", "FULL"]
    assert [p["preset"] for p in options["presets"]] == ["FAST", "BALANCED", "CUSTOM"]
    assert {"field": "traditionalSpider.maxDepth", "minimum": 1, "maximum": 10} in options["limits"]
    assert all(engine["available"] for engine in options["engines"])


async def test_a_draft_becomes_ready_and_no_longer_changes(api, data, db):
    custom = {"traditionalSpider": {"maxDepth": 3}}
    draft = await data("POST", "", scan_body(preset="CUSTOM", customization=custom))
    path = f"/{draft['id']}"
    assert (draft["status"], draft["createdBy"]) == ("DRAFT", ACTOR)
    assert draft["effectiveConfiguration"] is None

    body = {"type": "BASELINE", "preset": "CUSTOM", "customization": custom, "scope": SCOPE}
    preview = await data("POST", "/preview", body)
    assert preview["issues"] == []

    ready = await data("POST", f"{path}/validate", {"scope": SCOPE})
    assert (ready["status"], ready["validatedBy"]) == ("READY", ACTOR)
    configuration = ready["effectiveConfiguration"]
    assert configuration == preview["configuration"]
    assert configuration["scope"] == SCOPE
    assert configuration["traditionalSpider"]["maxDepth"] == 3
    assert configuration["zapVersion"] == "2.17.1"
    assert configuration["safeguards"] == {
        "onlyInScope": True,
        "scopeCheck": "STRICT",
        "submitForms": False,
        "avoidLogout": True,
    }

    assert (await api("PATCH", path, {"name": "Other"})).status_code == 409
    assert (await api("POST", f"{path}/validate", {"scope": SCOPE})).status_code == 409
    # Neither ZAP nor its catalogs change what was validated.
    await db.execute("UPDATE zap_settings SET version = '3.0.0'")
    again = await data("GET", path)
    assert again["effectiveConfiguration"] == configuration
    assert again["configurationHash"] == ready["configurationHash"]


async def test_no_analysis_follows_a_scan_unless_it_is_asked_for(data):
    options = await data("GET", "/options")
    assert {"field": "autoAnalysis.maxFindings", "minimum": 1, "maximum": 500} in options["limits"]
    draft = await data("POST", "", scan_body())
    path = f"/{draft['id']}"
    assert draft["autoAnalysis"] is None

    for asked in ({"maxFindings": 20}, {"maxFindings": None}):
        assert (await data("PATCH", path, {"autoAnalysis": asked}))["autoAnalysis"] == asked
        # Another change keeps it.
        assert (await data("PATCH", path, {"name": "Other"}))["autoAnalysis"] == asked
    ready = await data("POST", f"{path}/validate", {"scope": SCOPE})
    assert ready["autoAnalysis"] == {"maxFindings": None}

    other = await data("POST", "", scan_body(autoAnalysis={"maxFindings": 1}))
    cleared = await data("PATCH", f"/{other['id']}", {"autoAnalysis": None})
    assert cleared["autoAnalysis"] is None


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"autoAnalysis": {"maxFindings": 0}}, "autoAnalysis.maxFindings"),
        ({"autoAnalysis": {"maxFindings": 501}}, "autoAnalysis.maxFindings"),
        # "All of them" has to be said.
        ({"autoAnalysis": {}}, "autoAnalysis.maxFindings"),
        ({"type": "DISCOVERY", "autoAnalysis": {"maxFindings": 5}}, "autoAnalysis"),
    ],
)
async def test_an_analysis_that_makes_no_sense_is_refused(api, changes, field):
    refused = await api("POST", "", scan_body(**changes))
    assert refused.status_code in {400, 422}
    assert [one["field"] for one in refused.json()["error"]["details"]] == [field]


async def test_the_preview_says_that_the_agent_cannot_start(data, monkeypatch):
    async def disabled(_resources: object) -> Blocker:
        return Blocker.AI_DISABLED

    monkeypatch.setattr("app.modules.scans.router.agent_blocker", disabled)
    body = {"type": "BASELINE", "scope": SCOPE}
    assert (await data("POST", "/preview", body))["notices"] == []
    preview = await data("POST", "/preview", body | {"autoAnalysis": {"maxFindings": 5}})
    assert [notice["field"] for notice in preview["notices"]] == ["autoAnalysis"]
    assert "The AI policy is disabled." in preview["notices"][0]["message"]
    # It may be fixed before the end of the scan.
    assert preview["issues"] == []


async def test_the_same_choices_give_the_same_hash(data):
    hashes = set()
    for _ in range(2):
        scan = await data("POST", "", scan_body(preset="FAST"))
        ready = await data("POST", f"/{scan['id']}/validate", {"scope": SCOPE})
        hashes.add(ready["configurationHash"])
    assert len(hashes) == 1


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"type": "OTHER"}, "type"),
        ({"preset": "DEEP"}, "preset"),
        ({"name": "  "}, "name"),
        ({"status": "READY"}, "status"),
        ({"effectiveConfiguration": {}}, "effectiveConfiguration"),
        ({"customization": {}}, "customization"),
        (
            {"preset": "CUSTOM", "customization": {"traditionalSpider": {"maxDepth": 11}}},
            "customization.traditionalSpider.maxDepth",
        ),
        (
            {"preset": "CUSTOM", "customization": {"safeguards": {"onlyInScope": False}}},
            "customization.safeguards",
        ),
        ({"policyId": str(uuid4()), "type": "FULL"}, "policyId"),
        ({"authProfileId": str(uuid4())}, "authProfileId"),
    ],
)
async def test_refuses_what_cannot_be_a_scan(api, changes, field):
    assert fields(await api("POST", "", scan_body(**changes))) == [field]


async def test_a_change_checks_the_whole_draft(api, data, policy):
    custom = {"passiveScan": {"rules": [{"pluginId": PASSIVE_RULE, "alertThreshold": "OFF"}]}}
    draft = await data("POST", "", scan_body(preset="CUSTOM", customization=custom))
    path = f"/{draft['id']}"
    assert fields(await api("PATCH", path, {"type": "DISCOVERY"})) == ["customization.passiveScan"]
    assert fields(await api("PATCH", path, {"policyId": await policy()})) == ["policyId"]
    assert fields(await api("PATCH", path, {"preset": None})) == ["body"]
    assert (await data("GET", path))["customization"] == draft["customization"]

    fast = await data("PATCH", path, {"preset": "FAST", "type": "DISCOVERY", "name": "Short"})
    assert (fast["name"], fast["type"], fast["preset"]) == ("Short", "DISCOVERY", "FAST")
    assert fast["customization"] is None


async def test_tells_what_is_wrong_with_a_policy(data, db, policy):
    assert await issues(data, type="ACTIVE") == ["policyId"]
    strong = await policy(strength="INSANE")
    assert await issues(data, type="ACTIVE", policyId=strong) == ["policyId"]
    lost = await policy(policy_rule(1))
    assert await issues(data, type="ACTIVE", policyId=lost) == ["policyId"]
    idle = await policy(policy_rule(ACTIVE_RULE, enabled=False))
    assert await issues(data, type="ACTIVE", policyId=idle) == ["policyId"]
    known = await policy()
    assert await issues(data, type="ACTIVE", policyId=known) == []
    await db.execute("UPDATE zap_settings SET policies_add_ons_hash = $1", "b" * 64)
    await db.execute("UPDATE zap_settings SET inventory_at = now() + interval '1 minute'")
    assert await issues(data, type="ACTIVE", policyId=known) == ["policyId"]


async def test_tells_what_zap_lacks(data, db):
    unknown = [
        {"pluginId": plugin_id, "alertThreshold": "OFF"}
        for plugin_id in (PASSIVE_RULE, ACTIVE_RULE, 999_999)
    ]
    custom = {"preset": "CUSTOM", "customization": {"passiveScan": {"rules": unknown}}}
    assert await issues(data, **custom) == ["customization.passiveScan.rules"] * 2
    await db.execute("UPDATE zap_rules SET unavailable_at = now()")
    assert await issues(data, **custom) == ["customization.passiveScan.rules"] * 3

    without = "(SELECT jsonb_agg(a) FROM jsonb_array_elements(add_ons) a WHERE a->>'id' <> $1)"
    await db.execute(f"UPDATE zap_settings SET add_ons = {without}", "client")
    assert await issues(data, preset="BALANCED") == ["zap"]
    assert await issues(data, preset="FAST") == []
    options = await data("GET", "/options")
    assert {"engine": "CLIENT_SPIDER", "available": False} in options["engines"]

    await db.execute("UPDATE zap_settings SET enabled = false")
    assert await issues(data, preset="FAST") == ["zap"]
    await db.execute("DELETE FROM zap_settings")
    assert await issues(data, preset="FAST") == ["zap"]


async def test_a_scan_only_exists_for_its_own_target_and_project(api, data):
    scan = await data("POST", "", scan_body())
    path = f"/{scan['id']}"
    for elsewhere in ({"target": str(uuid4())}, {"project": str(uuid4())}):
        assert (await data("GET", **elsewhere))["total"] == 0
        for method, end, body in (
            ("GET", "", None),
            ("PATCH", "", {"name": "Mine"}),
            ("POST", "/validate", {"scope": SCOPE}),
            ("POST", "/archive", None),
        ):
            assert (await api(method, path + end, body, **elsewhere)).status_code == 404
        assert (await data("DELETE", **elsewhere))["count"] == 0
    assert (await api("GET", project=None)).status_code == 400
    assert (await api("POST", "", scan_body(id=scan["id"]))).status_code == 409


async def test_searches_archives_and_erases(api, data):
    first = await data("POST", "", scan_body(name="Nightly 100%"))
    second = await data("POST", "", scan_body(name="Release", type="DISCOVERY"))
    assert [s["id"] for s in (await data("GET"))["items"]] == [second["id"], first["id"]]
    assert (await data("GET", limit=1))["total"] == 2
    for query, found in (
        ({"search": "100%"}, 1),
        ({"search": "%r"}, 0),
        ({"type": "DISCOVERY"}, 1),
        ({"status": "READY"}, 0),
        ({"archived": True}, 0),
    ):
        assert (await data("GET", **query))["total"] == found

    archived = await data("POST", f"/{first['id']}/archive")
    assert (await data("POST", f"/{first['id']}/archive"))["archivedAt"] == archived["archivedAt"]
    assert (await api("PATCH", f"/{first['id']}", {"name": "x"})).status_code == 409
    assert (await api("POST", f"/{first['id']}/validate", {"scope": SCOPE})).status_code == 409
    assert (await data("GET", archived=True))["total"] == 1

    assert (await data("DELETE"))["count"] == 2
    assert (await data("GET"))["total"] == 0


async def test_searches_several_targets(data, place, db):
    here, there, hidden = place["targetId"], str(uuid4()), str(uuid4())
    beta = await data("POST", "", scan_body(name="beta", type="DISCOVERY"))
    alpha = await data("POST", "", scan_body(name="Alpha", preset="FAST"), target=there)
    await data("POST", "", scan_body(name="Hidden"), target=hidden)
    await db.execute(
        "UPDATE scans SET status = 'CANCELLED', started_at = now(), finished_at = now(),"
        " authorized_until = now(), validated_at = now(), configuration_hash = 'x',"
        " effective_configuration = '{}' WHERE id = $1",
        UUID(beta["id"]),
    )

    async def found(**query) -> list[str]:
        body = {"targetIds": [here, there]} | query
        page = await data("POST", "/search", body, project=None, target=None)
        assert page["total"] == len(page["items"])
        return [scan["name"] for scan in page["items"]]

    # The newest first, and never the scans of a target that is not listed.
    assert await found() == ["Alpha", "beta"]
    assert await found(targetIds=[there]) == ["Alpha"]
    assert await found(targetIds=[]) == []
    # Alphabetical, whatever the case.
    assert await found(sortBy="name", sortOrder="asc") == ["Alpha", "beta"]
    assert await found(sortBy="name") == ["beta", "Alpha"]
    # Those that never started come last, in both orders.
    assert await found(sortBy="startedAt") == ["beta", "Alpha"]
    assert await found(sortBy="startedAt", sortOrder="asc") == ["beta", "Alpha"]
    assert await found(preset="FAST") == ["Alpha"]
    assert await found(type="DISCOVERY", search="BET") == ["beta"]
    assert await found(statuses=["CANCELLED", "FAILED"]) == ["beta"]
    assert await found(statuses=["DRAFT", "CANCELLED"]) == ["Alpha", "beta"]

    await data("POST", f"/{alpha['id']}/archive", target=there)
    assert await found() == ["beta"]
    assert await found(archived=True) == ["Alpha"]


async def test_the_database_refuses_a_ready_scan_without_configuration(data, db):
    scan = await data("POST", "", scan_body())
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute("UPDATE scans SET status = 'READY' WHERE id = $1", UUID(scan["id"]))
