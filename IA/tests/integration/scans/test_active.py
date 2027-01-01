"""A scan that attacks. ZAP is a stub: see attack_stub.py."""

import asyncio

import pytest

from app.modules.scans import attack, runner, stages
from tests.integration.scans.conftest import (
    ACTIVE_RULE,
    LAB_SCOPE,
    OTHER_RULE,
    SCRIPT_RULE,
    borrowed,
    reaches,
    start_body,
    untouched,
)
from tests.support.scan_stub import APP, SECRET, alert
from tests.support.zap_stub import policy_rule


def attacking(policy: str, scan_type: str = "ACTIVE", **settings) -> dict:
    chosen = {"type": scan_type, "policyId": policy}
    if settings:
        chosen |= {"preset": "CUSTOM", "customization": {"activeScan": settings}}
    return chosen


def strengths(attack: dict) -> dict[str, str]:
    return {rule["id"]: rule["attackStrength"] for rule in attack["rules"]}


async def test_an_active_scan_explores_then_attacks(run_scan, data, lab, policy, db):
    lab.attack_alerts = [
        alert(ACTIVE_RULE, f"{APP}/about?id=1", risk="High", param="id", attack="'\"<b>")
    ]
    during = {}
    lab.hooks["ascan/scan"] = lambda: during.update(lab.options)
    chosen = await policy(name="Default Policy")
    scan = await run_scan(**attacking(chosen))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert scan["summary"]["attack"] == {
        "requests": 40,
        "rulesTotal": 1,
        "rulesDone": 1,
        "rulesSkipped": 0,
        "currentRule": None,
    }
    assert scan["summary"]["alerts"]["high"] == 1
    assert (scan["summary"]["warnings"], scan["summary"]["retries"]) == ([], 0)
    assert scan["attackRules"] == [
        {
            "pluginId": ACTIVE_RULE,
            "name": lab.attacks[0]["rules"][0]["name"],
            "host": APP,
            "state": "COMPLETED",
            "reason": None,
            "requests": 20,
            "alerts": 1,
            "seconds": 0,
        }
    ]

    (attack,) = lab.attacks
    # A copy with every strength written out, and nobody signed in.
    assert (attack["policy"], attack["user"]) == (f"vunlera-scan-{scan['id']}", None)
    assert strengths(attack) == {str(ACTIVE_RULE): "MEDIUM"}
    assert attack["options"] == {"callbacks": "", "mode": "protect"}
    # That of the user is read, and never written.
    assert set(lab.policies) == {"Default Policy"}
    written = [body["scanPolicyName"] for name, body in lab.calls if "setScanner" in name]
    assert set(written) == {attack["policy"]}
    assert during["ascan.MaxScanDurationInMins"] == "30"
    assert during["ascan.HostPerScan"] == "1"
    assert during["ascan.TargetParamsInjectable"] == str(1 + 2 + 32)
    # An active scan does not analyse passively. Its browsers find what the HTML hides.
    assert scan["summary"]["pendingAnalysis"] is None
    assert "clientSpider/scan" in lab.called
    assert untouched(lab)
    assert await borrowed(db) is None

    (found,) = (await data("GET", f"/{scan['id']}/alerts"))["items"]
    assert (found["pluginId"], found["param"], found["attack"]) == (ACTIVE_RULE, "id", "'\"<b>")


async def test_a_fast_active_scan_opens_no_browser(run_scan, lab, policy):
    scan = await run_scan(**attacking(await policy()) | {"preset": "FAST"})
    assert scan["status"] == "COMPLETED"
    assert "clientSpider/scan" not in lab.called


async def test_a_full_scan_does_it_all(run_scan, data, lab, policy):
    lab.attack_alerts = [alert(ACTIVE_RULE, risk="High")]
    steps = []
    lab.hooks |= {
        "spider/scan": lambda: steps.append("links"),
        "clientSpider/scan": lambda: steps.append("browser"),
        "ascan/scan": lambda: steps.append("attack"),
    }
    scan = await run_scan(**attacking(await policy(), "FULL"))
    assert scan["status"] == "COMPLETED"
    assert steps == ["browser", "links", "attack"]
    assert scan["summary"]["alerts"] == {"high": 1, "medium": 1, "low": 0, "informational": 0}
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 2
    assert untouched(lab)


async def test_a_changed_rule_uses_a_temporary_policy(run_scan, data, lab, policy):
    chosen = await policy(
        policy_rule(ACTIVE_RULE),
        policy_rule(SCRIPT_RULE, enabled=False),
        policy_rule(OTHER_RULE, attackStrength="HIGH", alertThreshold="LOW"),
        name="Default Policy",
    )
    original = [dict(rule) for rule in lab.policies["Default Policy"]]
    rules = [{"pluginId": SCRIPT_RULE, "attackStrength": "LOW", "alertThreshold": "HIGH"}]
    scan = await run_scan(**attacking(chosen, rules=rules))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    (attack,) = lab.attacks
    assert attack["policy"] == f"vunlera-scan-{scan['id']}"
    assert strengths(attack) == {
        str(ACTIVE_RULE): "MEDIUM",
        str(SCRIPT_RULE): "LOW",
        str(OTHER_RULE): "HIGH",
    }
    # That of the user never changes.
    assert lab.policies == {"Default Policy": original}
    written = [body["scanPolicyName"] for name, body in lab.calls if "setScanner" in name]
    assert set(written) == {attack["policy"]}
    assert untouched(lab)

    kept = scan["effectiveConfiguration"]["activeRules"]
    assert [(rule["pluginId"], rule["changed"]) for rule in kept] == [
        (ACTIVE_RULE, False),
        (OTHER_RULE, False),
        (SCRIPT_RULE, True),
    ]


async def test_the_hidden_default_of_a_policy_never_attacks(run_scan, lab, policy):
    """ZAP answers DEFAULT, and does not tell that this default is INSANE."""
    chosen = await policy(policy_rule(ACTIVE_RULE), name="St-Ins-Th-Med")
    scan = await run_scan(**attacking(chosen))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    (rule,) = scan["effectiveConfiguration"]["activeRules"]
    assert (rule["attackStrength"], rule["alertThreshold"]) == ("MEDIUM", "MEDIUM")
    (attack,) = lab.attacks
    assert attack["policy"] != "St-Ins-Th-Med"
    assert strengths(attack) == {str(ACTIVE_RULE): "MEDIUM"}


async def test_a_rule_that_is_not_proven_only_attacks_when_chosen(run_scan, data, lab, policy, db):
    """The policies of ZAP enable a Beta rule as soon as its add-on is installed."""
    await db.execute("UPDATE zap_rules SET maturity = 'beta' WHERE plugin_id = $1", OTHER_RULE)
    chosen = await policy(
        policy_rule(ACTIVE_RULE, attackStrength="LOW", alertThreshold="HIGH"),
        policy_rule(OTHER_RULE),
    )
    preview = await data("POST", "/preview", attacking(chosen) | {"scope": LAB_SCOPE})
    assert [rule["pluginId"] for rule in preview["configuration"]["activeRules"]] == [ACTIVE_RULE]
    (notice,) = [item["message"] for item in preview["notices"] if "Beta" in item["message"]]
    assert notice.startswith("1 Beta or Alpha rules")
    # Its own level is not a hidden one: it does not run.
    assert not any("MEDIUM" in item["message"] for item in preview["notices"])

    await run_scan(**attacking(chosen))
    assert list(strengths(lab.attacks[-1])) == [str(ACTIVE_RULE)]

    rules = [{"pluginId": OTHER_RULE, "attackStrength": "LOW", "alertThreshold": "MEDIUM"}]
    await run_scan(**attacking(chosen, rules=rules))
    assert sorted(strengths(lab.attacks[-1])) == sorted([str(ACTIVE_RULE), str(OTHER_RULE)])


async def test_a_rule_that_zap_does_not_change_attacks_nobody(run_scan, lab, policy):
    lab.stubborn = True
    scan = await run_scan(**attacking(await policy(), attackStrength="LOW"))
    assert (scan["status"], scan["error"]) == ("FAILED", "POLICY_NOT_WRITTEN")
    assert lab.attacks == []
    assert untouched(lab)


@pytest.mark.parametrize("change", ["edited", "deleted"])
async def test_a_policy_that_changed_in_zap_attacks_nobody(run_scan, lab, policy, change):
    chosen = await policy(name="Default Policy")
    if change == "edited":
        lab.policies["Default Policy"][0]["attackStrength"] = "INSANE"
    else:
        del lab.policies["Default Policy"]
        await policy(name="Another")
    scan = await run_scan(**attacking(chosen))
    assert (scan["status"], scan["error"]) == ("FAILED", "POLICY_CHANGED")
    assert "spider/scan" not in lab.called
    assert lab.attacks == []
    assert untouched(lab)


@pytest.mark.parametrize("change", ["added", "disabled", "removed"])
async def test_zap_may_change_a_rule_that_does_not_run(run_scan, lab, policy, db, change):
    """After a restart, ZAP adds the rule of a script, then changes it when it is read."""
    await db.execute("UPDATE zap_rules SET maturity = 'alpha' WHERE plugin_id = $1", OTHER_RULE)
    added, rules = policy_rule(OTHER_RULE), [policy_rule(ACTIVE_RULE)]
    chosen = await policy(*rules, *([] if change == "added" else [added]), name="Default Policy")
    lab.policies["Default Policy"] = {
        "added": [*rules, added],
        "disabled": [*rules, policy_rule(OTHER_RULE, enabled=False)],
        "removed": rules,
    }[change]
    scan = await run_scan(**attacking(chosen))
    assert (scan["status"], scan["error"], scan["summary"]["retries"]) == ("COMPLETED", None, 0)
    assert list(strengths(lab.attacks[-1])) == [str(ACTIVE_RULE)]


async def test_zap_may_change_a_rule_that_the_user_set(run_scan, lab, policy):
    """The scan has its own values for it."""
    chosen = await policy(name="Default Policy")
    lab.policies["Default Policy"][0]["attackStrength"] = "INSANE"
    rules = [{"pluginId": ACTIVE_RULE, "attackStrength": "LOW", "alertThreshold": "MEDIUM"}]
    scan = await run_scan(**attacking(chosen, rules=rules))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert strengths(lab.attacks[-1]) == {str(ACTIVE_RULE): "LOW"}


async def test_a_policy_that_zap_gives_wrong_at_first(run_scan, lab, policy, monkeypatch):
    """A ZAP that has just started."""
    chosen = await policy(name="Default Policy")
    rule = lab.policies["Default Policy"][0]
    right = dict(rule)
    rule["allDependenciesAvailable"] = "false"
    seen, configuration = [], attack.policy_configuration

    def read(rules: list) -> tuple:
        seen.append(rules)
        if len(seen) == 2:
            rule.update(right)
        return configuration(rules)

    monkeypatch.setattr(attack, "policy_configuration", read)
    scan = await run_scan(**attacking(chosen))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert scan["summary"]["retries"] == 2


async def test_a_new_policy_in_the_catalog_needs_a_new_scan(data, api, ready, zap, policy, db):
    scan = await ready(**attacking(await policy()))
    await db.execute("UPDATE zap_scan_policies SET configuration_hash = $1", "c" * 64)
    refusal = await api("POST", f"/{scan}/start", start_body())
    assert refusal.status_code == 409
    assert "policy changed" in refusal.json()["error"]["message"]


async def test_the_limits_of_the_user_reach_zap_and_leave_it(run_scan, lab, policy):
    lab.excluded.append({"parameter": "kept", "url": "*", "type": {"id": "1", "name": "Any"}})
    before = list(lab.excluded)
    scan = await run_scan(
        **attacking(
            await policy(),
            requestsPerSecond=5,
            threadCount=1,
            excludedParameters=[
                {"name": "token[]", "location": "ANY"},
                {"name": "lang", "location": "COOKIE"},
            ],
        )
    )
    assert scan["status"] == "COMPLETED"
    (attack,) = lab.attacks
    assert attack["excluded"][-2:] == [r"\Qtoken[]\E", r"\Qlang\E"]
    (limit,) = attack["rate_limits"].values()
    assert (limit["matchString"], limit["requestsPerSecond"]) == (r"\Qapp.lab\E", "5")
    assert lab.excluded == before
    lab.excluded.pop()
    assert untouched(lab)


async def test_an_application_without_anything_to_attack_is_told(run_scan, lab, policy):
    lab.attack_requests = 0
    scan = await run_scan(**attacking(await policy()))
    assert (scan["status"], scan["summary"]["warnings"]) == ("COMPLETED", ["NOTHING_ATTACKED"])
    assert untouched(lab)


async def test_a_rule_that_zap_skipped_is_told(run_scan, lab, policy):
    lab.last_rule = "Skipped, by user action"
    scan = await run_scan(**attacking(await policy()))
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["warnings"] == ["ACTIVE_RULES_SKIPPED"]
    assert scan["summary"]["attack"]["rulesSkipped"] == 1
    (rule,) = scan["attackRules"]
    assert (rule["state"], rule["reason"]) == ("SKIPPED", "Skipped, by user action")


async def test_an_attack_that_ignores_its_limit_is_stopped(run_scan, lab, policy, monkeypatch):
    lab.attack_polls = None
    clock = iter(range(0, 10_000_000, 700))
    monkeypatch.setattr(stages, "monotonic", lambda: next(clock))
    scan = await run_scan(**attacking(await policy(), maxDurationMinutes=1))
    assert scan["status"] == "COMPLETED"
    assert "ACTIVE_SCAN_TIME_LIMIT" in scan["summary"]["warnings"]
    assert "ascan/stopAllScans" in lab.called
    assert untouched(lab)


async def start(data, ready, queue, app, chosen):
    scan = await ready(**chosen)
    await data("POST", f"/{scan}/start", start_body())
    return scan, asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))


async def test_a_cancelled_attack_stops_and_keeps_its_results(
    zap, data, ready, queue, app, lab, policy
):
    lab.attack_polls = None
    lab.attack_alerts = [alert(ACTIVE_RULE, risk="High")]
    chosen = await policy(policy_rule(ACTIVE_RULE), policy_rule(OTHER_RULE))
    scan, job = await start(data, ready, queue, app, attacking(chosen))
    await reaches(data, scan, "ACTIVE_SCAN")
    async with asyncio.timeout(10):
        while (await data("GET", f"/{scan}"))["progress"] != 30:  # noqa: ASYNC110
            await asyncio.sleep(0.02)
    # More than at the last time that Vunlera counted them.
    lab.attack_requests = 75
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("CANCELLED", None)
    assert ended["summary"]["partial"] is True
    assert ended["summary"]["attack"]["requests"] == 75
    # What was not tested is told too.
    assert [rule["state"] for rule in ended["attackRules"]] == ["INTERRUPTED", "NOT_STARTED"]
    assert (await data("GET", f"/{scan}/alerts"))["total"] == 1
    assert untouched(lab)


async def test_a_question_that_zap_fails_to_answer_does_not_end_the_attack(run_scan, lab, policy):
    # ZAP is still building the attack when it is asked about it.
    lab.hooks["ascan/scan"] = lambda: lab.failures.update({"ascan/scans": 2})
    scan = await run_scan(**attacking(await policy()))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert lab.failures["ascan/scans"] == 0
    assert scan["summary"]["retries"] == 2
    assert lab.called.count("ascan/scan") == 1


async def test_an_attack_that_does_not_stop_is_never_a_success(
    zap, data, ready, queue, app, lab, policy, db, monkeypatch
):
    monkeypatch.setattr("app.integrations.zap.instance.STOP_SECONDS", 0.2)
    lab.attack_polls, lab.ignores_attack_stop = None, True
    chosen = attacking(await policy(), attackStrength="LOW")
    scan, job = await start(data, ready, queue, app, chosen)
    await reaches(data, scan, "ACTIVE_SCAN")
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "STOP_NOT_CONFIRMED")
    assert await borrowed(db)

    second, job = await start(data, ready, queue, app, {"preset": "FAST"})
    await job
    assert (await data("GET", f"/{second}"))["error"] == "ZAP_NOT_CLEAN"

    # ZAP listens again: the policy of the lost scan goes away before anything else.
    lab.ignores_attack_stop = False
    third, job = await start(data, ready, queue, app, {"preset": "FAST"})
    await job
    assert (await data("GET", f"/{third}"))["status"] == "COMPLETED"
    assert untouched(lab)


async def test_the_attack_of_somebody_else_is_left_alone(run_scan, lab, policy):
    lab.attacks.append({"policy": "Theirs", "rules": [], "left": None})
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_IN_USE")
    assert not {"ascan/stopAllScans", "core/newSession"} & set(lab.called)


async def test_an_alert_hides_what_it_repeats(run_scan, data, lab, policy):
    lab.attack_alerts = [alert(ACTIVE_RULE, attack=f"sid={SECRET}", evidence=f"sid={SECRET}")]
    scan = await run_scan(**attacking(await policy()))
    (found,) = (await data("GET", f"/{scan['id']}/alerts"))["items"]
    assert SECRET not in str(found)
