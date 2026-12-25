"""A whole scan, from the queue to its results. ZAP is a stub: see scan_stub.py."""

import asyncio
import time
from uuid import UUID, uuid4

import pytest

from app.modules.scans import runner, stages
from tests.integration.scans.conftest import LAB_SCOPE, start_body
from tests.support.processes import ROOT, run
from tests.support.scan_stub import APP, OPTIONS, SECRET, ScanStub, alert


def untouched(lab: ScanStub) -> bool:
    """ZAP is as it was before the scan."""
    before = ScanStub()
    return (
        lab.mode == before.mode
        and lab.options == OPTIONS
        and lab.rules == before.rules
        and lab.passive_enabled
        and list(lab.contexts) == ["Default Context"]
        and not lab.messages
        and set(lab.scans) == set(lab.ended)
    )


async def borrowed(db):
    return await db.fetchval("SELECT borrowed FROM zap_settings")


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
        "partial": False,
        "warnings": [],
    }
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
        ({"internet": True}, "NETWORK_NOT_RESTRICTED"),
        ({"network_error": "mode_violation"}, "NETWORK_NOT_VERIFIED"),
        ({"application_answers": False}, "TARGET_UNREACHABLE"),
        ({"domains_always_in_scope": [{"value": "x.example", "enabled": "true"}]}, "NOT_ALLOWED"),
        ({"contexts": {"Default Context": {}, "Somebody": {}}}, "ZAP_IN_USE"),
        ({"messages": ["http://somebody.example/"]}, "ZAP_IN_USE"),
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


async def test_a_slow_network_proves_nothing(run_scan, lab, monkeypatch):
    monkeypatch.setattr("app.integrations.zap.egress.PROBE_SECONDS", 0.3)
    # The application answers at once, the public address after our patience.
    slow = iter((0.0, 0.8))
    lab.hooks["core/accessUrl"] = lambda: time.sleep(next(slow))
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "NETWORK_NOT_VERIFIED")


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
    monkeypatch.setattr(stages, "_GRACE_SECONDS", -120)
    scan = await run_scan(type="DISCOVERY", preset="FAST")
    assert scan["status"] == "COMPLETED"
    assert "spider/stopAllScans" in lab.called
    assert untouched(lab)


async def test_an_analysis_that_does_not_end_is_partial(run_scan, data, lab, monkeypatch):
    lab.queue_shrinks = False
    clock = iter(range(0, 1_000_000, 400))
    # The analysis found something before it stalled.
    lab.hooks["pscan/recordsToScan"] = lambda: lab.raised or lab.raised.append(alert())
    monkeypatch.setattr(stages, "monotonic", lambda: next(clock))
    monkeypatch.setattr(stages, "_GRACE_SECONDS", 1_000_000)
    scan = await run_scan(preset="FAST")
    assert (scan["status"], scan["error"]) == ("TIMEOUT", "ANALYSIS_UNFINISHED")
    assert scan["summary"]["partial"] is True
    assert scan["summary"]["pendingAnalysis"] == 3
    # What was found is kept.
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert (await data("GET", f"/{scan['id']}/resources"))["total"] == 3
    assert untouched(lab)


async def running(data, scan: str, step: str) -> None:
    async with asyncio.timeout(20):
        while (await data("GET", f"/{scan}"))["step"] != step:  # noqa: ASYNC110
            await asyncio.sleep(0.02)


@pytest.mark.parametrize("step", ["TRADITIONAL_SPIDER", "CLIENT_SPIDER", "PASSIVE_SCAN"])
async def test_a_cancellation_waits_for_zap(zap, data, api, ready, queue, app, lab, step):
    lab.polls = None
    if step != "TRADITIONAL_SPIDER":
        lab.hooks["spider/status"] = lambda: lab.ended.append("0")
    if step == "PASSIVE_SCAN":
        lab.polls, lab.queue_shrinks = 1, False
    scan = await ready()
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await running(data, scan, step)
    first = await data("POST", f"/{scan}/cancel")
    again = await data("POST", f"/{scan}/cancel")
    assert {first["status"], again["status"]} <= {"CANCEL_REQUESTED", "CANCELLED"}
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("CANCELLED", None)
    assert ended["summary"]["partial"] is True
    assert (await data("GET", f"/{scan}/resources"))["total"] >= 3
    assert untouched(lab)
    assert (await data("POST", f"/{scan}/cancel"))["finishedAt"] == ended["finishedAt"]
    assert (await api("POST", f"/{scan}/start", start_body())).status_code == 409


async def test_a_cancellation_that_zap_ignores_is_not_a_success(
    zap, data, api, ready, queue, app, lab, db, monkeypatch
):
    monkeypatch.setattr("app.integrations.zap.instance._STOP_SECONDS", 0.2)
    lab.polls, lab.ignores_stop = None, True
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await running(data, scan, "TRADITIONAL_SPIDER")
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


async def test_zap_that_fails_during_the_exploration(run_scan, lab):
    lab.failures["spider/status"] = 1
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert untouched(lab)


async def test_a_browser_that_does_not_start_is_told(run_scan, lab):
    lab.browser_starts = False
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "BROWSER_UNAVAILABLE")
    # The first spider did find something.
    assert scan["summary"]["resources"] == 3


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
    await running(data, scan, "TRADITIONAL_SPIDER")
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
    await running(data, scan, "TRADITIONAL_SPIDER")
    resources = app.state.resources
    await resources.redis.delete(f"{resources.settings.redis_key_prefix}zap-session")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "ZAP_ERROR")
    assert "ZAP_NOT_CLEANED" in ended["summary"]["warnings"]
    assert "spider/stopAllScans" not in lab.called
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


async def test_starting_explains_its_refusals(zap, data, api, ready, queue, profile, db, app):
    draft = (await data("POST", "", {"id": str(uuid4()), "name": "A", "type": "BASELINE"}))["id"]

    async def refusal(scan: str, **changes) -> str:
        response = await api("POST", f"/{scan}/start", start_body(**changes))
        assert response.status_code == 409, response.text
        return response.json()["error"]["message"]

    assert "Only a validated scan" in await refusal(draft)
    scan = await ready()
    assert "scope changed" in await refusal(scan, scope=LAB_SCOPE | {"revision": 4})
    assert "engagement is over" in await refusal(scan, hours=-1)
    signed_in = await ready(authProfileId=await profile())
    assert "with a profile" in await refusal(signed_in)

    settings = app.state.resources.settings
    object.__setattr__(
        app.state.resources,
        "settings",
        settings.model_copy(update={"scan_client_spider_enabled": False}),
    )
    assert "client spider is turned off" in await refusal(scan)
    fast = await ready(preset="FAST")
    await db.execute("UPDATE zap_settings SET last_status = 'UNREACHABLE'")
    assert "not connected" in await refusal(fast)
    assert not queue


async def test_the_browser_is_off_by_default(zap, data, app):
    settings = app.state.resources.settings
    object.__setattr__(
        app.state.resources,
        "settings",
        settings.model_copy(update={"scan_client_spider_enabled": False}),
    )
    preview = await data("POST", "/preview", {"type": "BASELINE", "scope": LAB_SCOPE})
    assert [issue["field"] for issue in preview["issues"]] == ["clientSpider"]
    body = {"type": "BASELINE", "preset": "FAST", "scope": LAB_SCOPE}
    assert (await data("POST", "/preview", body))["issues"] == []
    engines = {e["engine"]: e["available"] for e in (await data("GET", "/options"))["engines"]}
    assert engines["CLIENT_SPIDER"] is False
    assert engines["TRADITIONAL_SPIDER"] is True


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
