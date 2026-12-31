"""The AJAX spider: off unless the user turns it on. ZAP is a stub: see scan_stub.py."""

import asyncio

import pytest

from app.modules.scans import runner, stages
from tests.integration.scans.conftest import LAB_SCOPE, reaches, start_body, untouched
from tests.support.scan_stub import APP, FONTS, SCRIPTS, STYLES

ALONE = {
    "traditionalSpider": {"enabled": False},
    "clientSpider": {"enabled": False},
    "ajaxSpider": {"enabled": True, "maxStates": 40, "maxDepth": 3, "browserCount": 1},
}
WITH_THE_OTHERS = {"ajaxSpider": {"enabled": True}}


def ajax(**sections):
    return {"preset": "CUSTOM", "customization": sections}


async def test_explores_between_the_two_others(run_scan, data, lab):
    lab.clicked_pages += [f"{APP}/profile", f"{APP}/about", f"{APP}/admin/users"]
    scan = await run_scan(**ajax(**WITH_THE_OTHERS))
    assert (scan["status"], scan["error"], scan["summary"]["warnings"]) == ("COMPLETED", None, [])
    started = [name for name in lab.called if name.endswith("Spider/scan") or name == "spider/scan"]
    order = list(dict.fromkeys(name for name in started if name != "ajaxSpider/scan"))
    asked = [call for call, params in lab.calls if call == "ajaxSpider/scan" and "url" in params]
    assert (order, asked) == (["clientSpider/scan", "spider/scan"], ["ajaxSpider/scan"])

    found = (await data("GET", f"/{scan['id']}/resources"))["items"]
    by_url = {item["url"]: (item["source"], item["statusCode"]) for item in found}
    assert by_url[f"{APP}/cart"] == ("AJAX_SPIDER", 200)
    # The client spider came first, but this one knows how the page was answered.
    assert by_url[f"{APP}/profile"] == ("CLIENT_SPIDER", 200)
    # Then the traditional one.
    assert by_url[f"{APP}/about"] == ("AJAX_SPIDER", 200)
    assert by_url[f"{APP}/api/items"] == ("TRADITIONAL_SPIDER", 200)
    assert f"{APP}/admin/users" not in by_url
    assert untouched(lab)


async def test_is_closed_to_what_is_out_of_the_scope(run_scan, lab):
    during = {}

    def look() -> None:
        during.update(lab.options)
        during["allowed"] = dict(lab.always_allowed)

    lab.hooks["ajaxSpider/numberOfResults"] = look
    scan = await run_scan(**ajax(**ALONE))
    assert scan["status"] == "COMPLETED"
    assert during["allowed"] == {SCRIPTS: False, STYLES: False, FONTS: False}
    assert {name: during[f"ajaxSpider.{name}"] for name in ("ScopeCheck", "LogoutAvoidance")} == {
        "ScopeCheck": "strict",
        "LogoutAvoidance": "true",
    }
    assert during["ajaxSpider.MaxCrawlStates"] == "40"
    assert during["ajaxSpider.MaxCrawlDepth"] == "3"
    assert during["ajaxSpider.MaxDuration"] == "5"
    # ZAP has its values again, and an exception that was off stays off.
    assert untouched(lab)


async def test_is_off_in_the_presets(run_scan, lab):
    assert (await run_scan())["status"] == "COMPLETED"
    # Only asked whether somebody uses it.
    assert not any(params for call, params in lab.calls if call.startswith("ajaxSpider/"))


async def test_a_browser_that_does_not_start_is_told(run_scan, lab, monkeypatch):
    monkeypatch.setattr("app.integrations.zap.spiders._POLL_SECONDS", 1)
    monkeypatch.setattr("app.integrations.zap.spiders._AJAX_STARTS_WITHIN", 1)
    lab.browser_starts, lab.polls = False, 0
    scan = await run_scan(**ajax(**ALONE))
    assert (scan["status"], scan["error"]) == ("FAILED", "BROWSER_UNAVAILABLE")
    assert untouched(lab)


async def test_the_one_of_somebody_else_is_left_alone(run_scan, lab):
    lab.ajax_busy = True
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_IN_USE")
    assert "ajaxSpider/stop" not in lab.called


async def test_a_limit_that_zap_ignores_stops_it(run_scan, lab, monkeypatch):
    lab.polls = None
    monkeypatch.setattr(stages, "GRACE_SECONDS", -300 + 0.1)
    scan = await run_scan(**ajax(**ALONE))
    assert scan["status"] == "COMPLETED"
    assert "ajaxSpider/stop" in lab.called
    assert untouched(lab)


async def test_a_cancellation_waits_for_its_browsers(zap, data, ready, queue, app, lab):
    lab.polls = None
    scan = await ready(**ajax(**ALONE))
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "AJAX_SPIDER")
    assert (await data("GET", f"/{scan}"))["progress"] is None
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["summary"]["partial"]) == ("CANCELLED", True)
    assert (await data("GET", f"/{scan}/resources"))["total"] == 2
    assert untouched(lab)


async def test_browsers_that_do_not_stop_are_not_a_success(
    zap, data, ready, queue, app, lab, monkeypatch
):
    monkeypatch.setattr("app.integrations.zap.instance.STOP_SECONDS", 0.2)
    lab.polls, lab.ignores_stop = None, True
    scan = await ready(**ajax(**ALONE))
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "AJAX_SPIDER")
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "STOP_NOT_CONFIRMED")


@pytest.mark.parametrize("method", ["BROWSER", "FORM"])
async def test_only_signs_in_with_a_browser(run_scan, data, account, lab, method):
    profile = await account(method)
    choices = ajax(**WITH_THE_OTHERS) | {"authProfileId": profile}
    asked = {"type": "BASELINE", "scope": LAB_SCOPE} | choices
    preview = await data("POST", "/preview", asked)
    off = [notice["field"] for notice in preview["notices"]]
    assert ("ajaxSpider" in off) is (method == "FORM")
    scan = await run_scan(**choices)
    assert scan["status"] == "COMPLETED"
    assert ("ajaxSpider/scanAsUser" in lab.called) is (method == "BROWSER")
    assert untouched(lab)
