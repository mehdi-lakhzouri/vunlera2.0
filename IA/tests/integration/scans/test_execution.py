"""A whole scan, from the queue to its results. ZAP is a stub: see scan_stub.py."""

import asyncio
from uuid import UUID, uuid4

import pytest

from app.integrations.zap.instance import Lease, ZapLostError
from app.modules.scans import runner, stages
from app.modules.scans.enums import ScanStatus, ScanStep
from app.modules.scans.execution import Execution
from app.modules.validation.enums import Blocker
from tests.integration.scans.conftest import (
    LAB_SCOPE,
    PASSIVE_RULE,
    borrowed,
    reaches,
    start_body,
    untouched,
)
from tests.support.processes import ROOT, run
from tests.support.scan_stub import APP, SECRET, alert
from tests.support.zap_stub import rule


async def test_a_baseline_explores_then_analyses(run_scan, data, lab, db):
    during = {}

    def look() -> None:
        during.update(mode=lab.mode, options=dict(lab.options), rules=dict(lab.rules))
        during["contexts"] = [c for name, c in lab.contexts.items() if name != "Default Context"]

    lab.hooks["spider/scan"] = look
    scan = await run_scan()
    assert (scan["status"], scan["error"], scan["step"]) == ("COMPLETED", None, None)
    assert scan["summary"] == {
        "resources": 5,
        "messages": 5,
        "alerts": {"high": 0, "medium": 1, "low": 0, "informational": 0},
        "pendingAnalysis": 0,
        "signIn": None,
        "attack": None,
        "apiImport": None,
        "callbacks": None,
        "analysis": None,
        "retries": 0,
        "partial": False,
        "warnings": [],
    }
    assert scan["attackRules"] is None
    assert scan["startedAt"] <= scan["finishedAt"]
    assert scan["durationSeconds"] >= 0

    assert during["mode"] == "protect"
    assert during["options"]["spider.MaxDepth"] == "5"
    assert during["options"]["spider.ProcessForm"] == "false"
    assert during["options"]["spider.PostForm"] == "false"
    assert during["options"]["spider.LogoutAvoidance"] == "true"
    assert during["options"]["pscan.scanOnlyInScope"] == "true"
    assert {rule["alertThreshold"] for rule in during["rules"].values()} == {"MEDIUM"}
    (context,) = during["contexts"]
    assert context["scope"]
    assert context["exclude"] == [rf"\Q{APP}/admin\E([/?#].*)?"]

    assert untouched(lab)
    assert await borrowed(db) is None

    found = await data("GET", f"/{scan['id']}/resources")
    assert found["total"] == 5
    by_url = {item["url"]: item for item in found["items"]}
    assert by_url[f"{APP}/about"] | {"id": ""} == {
        "id": "",
        "source": "TRADITIONAL_SPIDER",
        "url": f"{APP}/about",
        "method": "GET",
        "statusCode": 200,
    }
    assert by_url[f"{APP}/profile"]["source"] == "CLIENT_SPIDER"
    assert by_url[f"{APP}/profile"]["statusCode"] is None


async def test_the_analyses_follow_the_scan_and_never_change_its_end(run_scan, monkeypatch):
    async def none(_resources: object) -> Blocker:
        return Blocker.NO_MODEL

    monkeypatch.setattr("app.modules.validation.requests.agent_blocker", none)
    scan = await run_scan(autoAnalysis={"maxFindings": None})
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert scan["summary"]["analysis"] == {"started": 0, "left": 1, "blocker": "NO_MODEL"}
    assert scan["summary"]["alerts"]["medium"] == 1


async def test_a_discovery_analyses_nothing(run_scan, data, lab):
    seen = []
    lab.hooks["spider/scan"] = lambda: seen.append(lab.passive_enabled)
    scan = await run_scan(type="DISCOVERY", preset="FAST")
    assert (scan["status"], scan["summary"]["alerts"]) == ("COMPLETED", None)
    assert scan["summary"]["pendingAnalysis"] is None
    assert seen == [False]
    assert "clientSpider/scan" not in lab.called
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 0
    assert untouched(lab)


async def test_only_what_is_inside_the_scope_is_kept(run_scan, data, lab):
    lab.pages.append(f"{APP}/admin/users")
    lab.alerts.append(alert(10020, "http://elsewhere.example/", evidence="not ours"))
    lab.hooks["core/urls"] = lambda: lab.messages.append(f"{APP}/%61dmin/users")
    scan = await run_scan()
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["warnings"] == ["EXCLUDED_PATH_REACHED"]
    found = await data("GET", f"/{scan['id']}/resources")
    assert not [item for item in found["items"] if "dmin" in item["url"]]
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1


async def test_an_origin_outside_the_scope_is_a_failure(run_scan, lab):
    lab.extra_sites.append("http://elsewhere.example")
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "OUT_OF_SCOPE")
    assert scan["summary"]["partial"] is True
    assert untouched(lab)


# What must be true before the first page


@pytest.mark.parametrize(
    ("changes", "error"),
    [
        ({"application_answers": False}, "TARGET_UNREACHABLE"),
        ({"domains_always_in_scope": [{"value": "x.example", "enabled": "true"}]}, "NOT_ALLOWED"),
        ({"contexts": {"Default Context": {}, "Somebody": {}}}, "ZAP_IN_USE"),
    ],
)
async def test_refuses_to_explore(run_scan, lab, db, changes, error):
    for name, value in changes.items():
        setattr(lab, name, value)
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", error)
    assert "spider/scan" not in lab.called
    assert await borrowed(db) is None
    if error == "ZAP_IN_USE":
        assert "core/newSession" not in lab.called
    else:
        assert untouched(lab)


async def test_the_configuration_cannot_change_after_the_validation(
    zap, data, api, ready, queue, app, db
):
    scan = await ready()
    alter = (
        "UPDATE scans SET effective_configuration = jsonb_set(effective_configuration,"
        " '{traditionalSpider,maxDepth}', '9') WHERE id = $1"
    )
    other = await ready()
    await db.execute(alter, UUID(other))
    refusal = await api("POST", f"/{other}/start", start_body())
    assert refusal.status_code == 409
    assert "altered" in refusal.json()["error"]["message"]

    await data("POST", f"/{scan}/start", start_body())
    await db.execute(alter, UUID(scan))
    await runner.run_scan(app.state.resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "CONFIGURATION_ALTERED")


# Limits, cancellations and failures


async def test_a_spider_that_ignores_its_limit_is_stopped(run_scan, lab, monkeypatch):
    lab.polls = None
    monkeypatch.setattr(stages, "GRACE_SECONDS", -120)
    scan = await run_scan(type="DISCOVERY", preset="FAST")
    assert scan["status"] == "COMPLETED"
    assert "spider/stopAllScans" in lab.called
    assert untouched(lab)


@pytest.fixture
def slow(monkeypatch):
    """ZAP does not answer this call in time, so many times."""
    # Long enough for the other calls, even on a busy machine.
    monkeypatch.setattr(runner, "_CALL_SECONDS", 2)

    def configure(lab, call: str, times: int) -> None:
        lab.delays[call] = 3

        def answered() -> None:
            if lab.called.count(call) >= times:
                lab.delays.pop(call, None)

        lab.hooks[call] = answered

    return configure


@pytest.mark.parametrize(
    "call", ["spider/status", "clientSpider/status", "core/urls", "pscan/recordsToScan"]
)
async def test_a_zap_too_busy_to_answer_is_asked_again(run_scan, lab, slow, call):
    slow(lab, call, 2)
    scan = await run_scan(type="BASELINE")
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert lab.called.count(call) > 2
    # Asked again for its progress, never told twice to start.
    assert lab.called.count("spider/scan") == 1
    assert lab.called.count("clientSpider/scan") == 1


@pytest.mark.parametrize(
    "call",
    ["spider/status", "spider/stopAllScans", "spider/scans", "core/sites", "alert/alerts"],
)
async def test_a_zap_that_hangs_up_loses_nothing(run_scan, data, lab, call):
    lab.hang_ups[call] = 2
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert lab.hang_ups[call] == 0
    # The stop has its own patience, in the log only.
    assert scan["summary"]["retries"] == (
        0 if call in {"spider/stopAllScans", "spider/scans"} else 2
    )
    # Read again from the start, stored once.
    assert (await data("GET", f"/{scan['id']}/resources"))["total"] == 5
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert untouched(lab)


async def test_a_stop_that_zap_is_slow_to_obey_loses_nothing(run_scan, data, lab, slow):
    slow(lab, "spider/stopAllScans", 2)
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1


async def test_a_zap_that_stays_silent_ends_the_scan(run_scan, lab, slow, monkeypatch):
    monkeypatch.setattr(stages, "PATIENCE_SECONDS", 0.5)
    slow(lab, "spider/status", 1_000)
    scan = await run_scan(type="DISCOVERY")
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")


async def test_an_action_without_an_answer_is_never_repeated(run_scan, lab, slow):
    slow(lab, "spider/scan", 1_000)
    scan = await run_scan(type="DISCOVERY")
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert lab.called.count("spider/scan") == 1


async def test_an_analysis_that_does_not_end_is_partial(run_scan, data, lab, monkeypatch):
    lab.queue_shrinks = False
    clock = iter(range(0, 1_000_000, 400))
    # The analysis found something before it stalled.
    lab.hooks["pscan/recordsToScan"] = lambda: lab.raised or lab.raised.append(alert())
    monkeypatch.setattr(stages, "monotonic", lambda: next(clock))
    monkeypatch.setattr(stages, "GRACE_SECONDS", 1_000_000)
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("TIMEOUT", "ANALYSIS_UNFINISHED")
    assert scan["summary"]["partial"] is True
    assert scan["summary"]["pendingAnalysis"] == 3
    # What was found is kept.
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert (await data("GET", f"/{scan['id']}/resources"))["total"] == 3
    assert untouched(lab)


@pytest.mark.parametrize("step", ["TRADITIONAL_SPIDER", "CLIENT_SPIDER", "PASSIVE_SCAN"])
async def test_a_cancellation_waits_for_zap(zap, data, api, ready, queue, app, lab, step):
    lab.polls = None
    if step != "CLIENT_SPIDER":
        lab.hooks["clientSpider/status"] = lambda: lab.ended.append("0")
    if step == "PASSIVE_SCAN":
        lab.polls, lab.queue_shrinks = 1, False
    scan = await ready()
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, step)
    first = await data("POST", f"/{scan}/cancel")
    again = await data("POST", f"/{scan}/cancel")
    assert {first["status"], again["status"]} <= {"CANCEL_REQUESTED", "CANCELLED"}
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("CANCELLED", None)
    assert ended["summary"]["partial"] is True
    assert (await data("GET", f"/{scan}/resources"))["total"] >= 2
    assert untouched(lab)
    assert (await data("POST", f"/{scan}/cancel"))["finishedAt"] == ended["finishedAt"]
    assert (await api("POST", f"/{scan}/start", start_body())).status_code == 409


async def test_the_last_requests_of_the_browsers_are_forgotten(run_scan, lab):
    late = iter((f"{APP}/late",))

    def closing() -> None:
        calls = lab.called
        explored = "clientSpider/scan" in calls
        if explored and "core/newSession" in calls[calls.index("clientSpider/scan") :]:
            lab.messages.extend(next(late, "").split())

    lab.hooks["core/numberOfMessages"] = closing
    assert (await run_scan())["status"] == "COMPLETED"
    assert next(late, None) is None
    assert lab.messages == []


async def test_a_cancellation_that_zap_ignores_is_not_a_success(
    zap, data, api, ready, queue, app, lab, db, monkeypatch
):
    monkeypatch.setattr("app.integrations.zap.instance.STOP_SECONDS", 0.2)
    lab.polls, lab.ignores_stop = None, True
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "TRADITIONAL_SPIDER")
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "STOP_NOT_CONFIRMED")
    assert ended["summary"]["warnings"] == ["ZAP_NOT_CLEANED"]
    assert await borrowed(db)

    # ZAP is not used again until it is in order.
    second = await ready(preset="FAST")
    await data("POST", f"/{second}/start", start_body())
    before = lab.called.count("spider/scan")
    await runner.run_scan(app.state.resources, queue.pop())
    assert (await data("GET", f"/{second}"))["error"] == "ZAP_NOT_CLEAN"
    assert lab.called.count("spider/scan") == before

    # It answers again: the next scan puts it back in order, then runs.
    lab.ignores_stop, lab.polls = False, 1
    third = await ready(preset="FAST")
    await data("POST", f"/{third}/start", start_body())
    await runner.run_scan(app.state.resources, queue.pop())
    assert (await data("GET", f"/{third}"))["status"] == "COMPLETED"
    assert await borrowed(db) is None
    assert untouched(lab)


async def test_a_cleaning_that_fails_is_not_hidden(run_scan, lab, db):
    lab.hooks["pscan/clearQueue"] = lambda: lab.failures.update({"core/newSession": 1})
    scan = await run_scan()
    # Its results are complete, and it says what it left.
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["warnings"] == ["ZAP_NOT_CLEANED"]
    assert await borrowed(db)


async def test_zap_that_fails_during_the_exploration(run_scan, lab, monkeypatch):
    monkeypatch.setattr(stages, "PATIENCE_SECONDS", 0.1)
    lab.failures["spider/status"] = 1_000
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert untouched(lab)


async def test_a_page_that_both_spiders_found_belongs_to_the_first(run_scan, data, lab):
    lab.browser_pages.append(f"{APP}/about")
    scan = await run_scan()
    found = (await data("GET", f"/{scan['id']}/resources"))["items"]
    about = next(item for item in found if item["url"] == f"{APP}/about")
    # The other one knows how it was answered.
    assert (about["source"], about["method"], about["statusCode"]) == ("CLIENT_SPIDER", "GET", 200)


async def test_a_browser_that_does_not_start_is_told(run_scan, lab):
    lab.browser_starts = False
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "BROWSER_UNAVAILABLE")
    # Told at once: nothing else ran.
    assert "spider/scan" not in lab.called


async def test_the_end_of_the_engagement_stops_the_scan(zap, data, ready, queue, app, lab, db):
    lab.polls = None
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    await db.execute("UPDATE scans SET authorized_until = now() + interval '1 second'")
    await runner.run_scan(app.state.resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "AUTHORIZATION_EXPIRED")
    assert untouched(lab)


async def test_a_scan_erased_while_it_runs_still_cleans_zap(zap, data, ready, queue, app, lab, db):
    lab.polls = None
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "TRADITIONAL_SPIDER")
    await data("DELETE", "")
    await job
    assert await db.fetchval("SELECT count(*) FROM scan_resources") == 0
    assert untouched(lab)


async def test_disabling_zap_stops_the_scan(run_scan, lab, db):
    loop = asyncio.get_running_loop()

    def disable() -> None:
        query = "UPDATE zap_settings SET enabled = false"
        asyncio.run_coroutine_threadsafe(db.execute(query), loop).result(5)

    lab.hooks["spider/scan"] = disable
    lab.polls = None
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("FAILED", "NOT_ALLOWED")
    assert untouched(lab)


# One at a time, and once


async def test_one_scan_at_a_time_on_zap(zap, data, api, ready, queue):
    first, second = await ready(), await ready()
    await data("POST", f"/{first}/start", start_body())
    refusal = await api("POST", f"/{second}/start", start_body())
    assert refusal.status_code == 409
    assert "already runs a scan" in refusal.json()["error"]["message"]
    assert (await api("POST", f"/{first}/archive")).status_code == 409
    assert (await data("POST", f"/{first}/cancel"))["status"] == "CANCELLED"
    assert (await data("POST", f"/{second}/start", start_body()))["status"] == "QUEUED"


async def test_two_starts_at_once(zap, api, ready, queue):
    scans = [await ready() for _ in range(4)]
    answers = await asyncio.gather(
        *(api("POST", f"/{scan}/start", start_body()) for scan in scans for _ in range(2))
    )
    assert sorted(answer.status_code for answer in answers) == [202, *[409] * 7]
    assert len(queue) == 1


async def test_a_message_delivered_twice_runs_once(run_scan, app, lab):
    scan = await run_scan(preset="FAST")
    calls = len(lab.calls)
    await runner.run_scan(app.state.resources, UUID(scan["id"]))
    await runner.run_scan(app.state.resources, uuid4())
    assert len(lab.calls) == calls


async def test_waits_for_whoever_uses_zap(zap, data, ready, queue, app, lab, monkeypatch):
    monkeypatch.setattr(runner, "_PATIENCE_SECONDS", 0.2)
    scan = await ready()
    await data("POST", f"/{scan}/start", start_body())
    resources = app.state.resources
    key = f"{resources.settings.redis_key_prefix}zap-session"
    async with resources.redis.lock(key, timeout=30):
        await runner.run_scan(resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"], lab.calls) == ("FAILED", "ZAP_BUSY", [])


async def test_a_lost_lease_leaves_zap_to_its_new_user(zap, data, ready, queue, app, lab, db):
    lab.polls = None
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "TRADITIONAL_SPIDER")
    resources = app.state.resources
    await resources.redis.delete(f"{resources.settings.redis_key_prefix}zap-session")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "ZAP_ERROR")
    assert "ZAP_NOT_CLEANED" in ended["summary"]["warnings"]
    assert "spider/stopAllScans" not in lab.called
    assert await borrowed(db)


async def test_a_silent_redis_does_not_leave_zap_running(run_scan, lab, db, monkeypatch):
    """The lease cannot be renewed, and is still ours: nobody else can stop ZAP."""
    lab.polls = None
    renew = Lease.renew

    async def silent(lease: Lease) -> None:
        if "spider/scan" in lab.called:
            raise ZapLostError
        await renew(lease)

    monkeypatch.setattr(Lease, "renew", silent)
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert scan["summary"]["partial"] is True
    assert "ZAP_NOT_CLEANED" in scan["summary"]["warnings"]
    assert "spider/stopAllScans" in lab.called
    assert await borrowed(db)


@pytest.mark.parametrize(
    ("failure", "error", "stopped"),
    [
        # PostgreSQL. ZAP is still ours.
        (OSError, "INTERNAL_ERROR", True),
        # Somebody else has it, and may use it.
        (ZapLostError, "STOP_NOT_CONFIRMED", False),
    ],
)
async def test_a_failure_just_before_the_stop_is_never_a_success(
    run_scan, data, lab, db, monkeypatch, failure, error, stopped
):
    show = Execution.show

    async def fails(run: Execution, progress: int | None = None) -> ScanStatus | None:
        if run.step is ScanStep.COLLECTING:
            if failure is ZapLostError:
                monkeypatch.setattr(run.lease, "_ends_at", 0)
            raise failure
        return await show(run, progress)

    monkeypatch.setattr(Execution, "show", fails)
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("FAILED", error)
    assert scan["summary"]["partial"] is True
    assert "ZAP_NOT_CLEANED" in scan["summary"]["warnings"]
    assert ("spider/stopAllScans" in lab.called) is stopped
    assert await borrowed(db)


async def test_a_lost_worker_is_noticed(zap, data, ready, queue, db):
    waiting = await ready()
    await data("POST", f"/{waiting}/start", start_body())
    await db.execute("UPDATE scans SET queued_at = now() - interval '11 minutes'")
    assert (await data("GET", f"/{waiting}"))["error"] == "WORKER_LOST"

    silent = await ready()
    await data("POST", f"/{silent}/start", start_body())
    await db.execute(
        "UPDATE scans SET status = 'CANCEL_REQUESTED', started_at = now(),"
        " heartbeat_at = now() - interval '4 minutes' WHERE id = $1",
        UUID(silent),
    )
    ended = await data("GET", f"/{silent}")
    assert (ended["status"], ended["error"]) == ("FAILED", "WORKER_LOST")


# Starting


async def test_starting_explains_its_refusals(zap, data, api, ready, queue, db):
    draft = (await data("POST", "", {"id": str(uuid4()), "name": "A", "type": "BASELINE"}))["id"]

    async def refusal(scan: str, **changes) -> str:
        response = await api("POST", f"/{scan}/start", start_body(**changes))
        assert response.status_code == 409, response.text
        return response.json()["error"]["message"]

    assert "Only a validated scan" in await refusal(draft)
    scan = await ready()
    assert "scope changed" in await refusal(scan, scope=LAB_SCOPE | {"revision": 4})
    assert "engagement is over" in await refusal(scan, hours=-1)
    fast = await ready(preset="FAST")
    await db.execute("UPDATE zap_settings SET last_status = 'UNREACHABLE'")
    assert "not connected" in await refusal(fast)
    assert not queue


async def test_a_queue_that_does_not_answer_changes_nothing(zap, data, api, ready, monkeypatch):
    def fail(_: UUID) -> None:
        raise ConnectionError(SECRET)

    monkeypatch.setattr("app.modules.scans.execution_router._enqueue", fail)
    scan = await ready()
    response = await api("POST", f"/{scan}/start", start_body())
    assert response.status_code == 503
    assert SECRET not in response.text
    after = await data("GET", f"/{scan}")
    assert (after["status"], after["queuedAt"]) == ("READY", None)


async def test_cancels_every_scan_of_a_target(zap, data, ready, queue, place):
    scan = await ready()
    await data("POST", f"/{scan}/start", start_body())
    assert await data("POST", "/cancel", target=str(uuid4())) == {"count": 0}
    assert await data("POST", "/cancel", project=str(uuid4()), target=None) == {"count": 0}
    assert await data("POST", "/cancel", target=None) == {"count": 1}
    assert (await data("GET", f"/{scan}"))["status"] == "CANCELLED"


async def test_going_back_keeps_the_configurations(run_scan, data, db):
    scan = await run_scan(preset="FAST")
    for command in (("downgrade", "0008_scans"), ("upgrade", "head")):
        result = await asyncio.to_thread(run, "alembic", "-c", str(ROOT / "alembic.ini"), *command)
        assert result.returncode == 0, result.stderr
    # Types changed: a connection must forget what it prepared.
    await db.reload_schema_state()
    row = await db.fetchrow("SELECT status::text, configuration_hash, error::text FROM scans")
    assert tuple(row) == ("READY", scan["configurationHash"], None)
    assert await db.fetchval("SELECT count(*) FROM scan_resources") == 0


async def test_a_passive_rule_that_is_not_proven_only_runs_when_chosen(run_scan, zap, lab):
    zap.passive_rules = [
        rule(10038, "Proven"),
        rule(10020, "Not proven", status="beta"),
        rule(10010, "Not proven either", status="alpha"),
    ]
    during = {}
    lab.hooks["spider/scan"] = lambda: during.update(
        {number: state["enabled"] for number, state in lab.rules.items()}
    )
    await run_scan()
    assert (during[10038], during[10020], during[10010]) == ("true", "false", "false")

    chosen = [{"pluginId": PASSIVE_RULE, "alertThreshold": "LOW"}]
    zap.passive_rules[0]["status"] = "beta"
    await run_scan(preset="CUSTOM", customization={"passiveScan": {"rules": chosen}})
    assert (during[10038], during[10020]) == ("true", "false")
    assert untouched(lab)
