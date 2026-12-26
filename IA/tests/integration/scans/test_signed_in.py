"""A scan with the session of a test account. The application is in user_stub.py."""

import asyncio
from uuid import UUID, uuid4

import pytest

from app.integrations.zap.passive import SESSION_RULE
from app.modules.scans import runner, signed_in
from tests.integration.scans.conftest import (
    LAB_SCOPE,
    SCRIPT,
    start_body,
    untouched,
)
from tests.support.login_app import PASSWORD, PROOF
from tests.support.scan_stub import APP, alert


@pytest.fixture
def often(monkeypatch):
    """The session is checked each time that ZAP is asked for its progress."""
    monkeypatch.setattr(signed_in, "_CHECK_EVERY", -1)


@pytest.fixture
def lab_preview(data):
    async def ask(**choices):
        return await data("POST", "/preview", {"type": "BASELINE", "scope": LAB_SCOPE} | choices)

    return ask


@pytest.fixture
def lab_issues(lab_preview):
    async def ask(**choices):
        return (await lab_preview(**choices))["issues"]

    return ask


def told(scan: dict) -> tuple:
    session = scan["summary"]["signIn"]
    return session["signedIn"], session["reason"], session["signIns"]


# Signing in


@pytest.mark.parametrize("method", ["FORM", "BROWSER", "JSON", "HTTP", "MANUAL"])
async def test_the_whole_scan_has_the_session(run_scan, data, lab, account, policy, method):
    profile = await account(method)
    scan = await run_scan(type="FULL", policyId=await policy(), authProfileId=profile)
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert told(scan) == (True, None, 1)
    calls = lab.called
    assert "spider/scanAsUser" in calls
    assert "spider/scan" not in calls
    (attack,) = lab.attacks
    assert attack["user"] == "7"
    # ZAP can only sign in the browsers of a browser method.
    assert ("clientSpider/scan" in calls) == (method == "BROWSER")
    # Signed in before anything is explored, and out once nothing runs.
    assert calls.index("users/pollAsUser") < calls.index("spider/scanAsUser")
    # A pasted session must survive.
    assert lab.signed_in == (method == "MANUAL")
    lab.signed_in = False
    assert untouched(lab)
    configuration = scan["effectiveConfiguration"]
    assert configuration["authentication"]["id"] == profile
    assert PASSWORD not in str(scan)
    assert (await data("GET", f"/{scan['id']}/resources"))["total"] >= 3


async def test_the_browsers_explore_as_much_as_without_an_account(run_scan, data, lab, account):
    """Signing in shows them the first pages: they must stay new for the client spider."""
    scan = await run_scan(type="DISCOVERY", authProfileId=await account("BROWSER"))
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    found = await data("GET", f"/{scan['id']}/resources", source="CLIENT_SPIDER")
    assert set(lab.browser_pages) <= {item["url"] for item in found["items"]}
    calls = lab.called
    spiders = [name for name in calls if name in {"clientSpider/scan", "spider/scanAsUser"}]
    assert spiders == ["clientSpider/scan", "spider/scanAsUser"]
    # Proven, closed, then opened again for the rest: for the user, one sign-in.
    first, second = (i for i, name in enumerate(calls) if name == "users/authenticateAsUser")
    assert first < calls.index("clientSpider/scan") < second < calls.index("spider/scanAsUser")
    assert told(scan) == (True, None, 1)
    assert lab.signed_in is False


@pytest.mark.parametrize("scan_type", ["DISCOVERY", "BASELINE", "ACTIVE", "FULL"])
async def test_the_token_of_a_session_is_found(run_scan, data, lab, account, policy, scan_type):
    """A passive rule of ZAP finds it, whatever the type of the scan analyses."""
    lab.uses_token = True
    lab.alerts = [alert(), alert(SESSION_RULE)]
    during: dict = {}
    lab.hooks["users/authenticateAsUser"] = lambda: during.update(
        {rule: state["enabled"] == "true" for rule, state in lab.rules.items()}
    )
    attacks = {"policyId": await policy()} if scan_type in {"ACTIVE", "FULL"} else {}
    scan = await run_scan(type=scan_type, authProfileId=await account("BROWSER"), **attacks)
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert told(scan) == (True, None, 1)
    analyses = scan_type in {"BASELINE", "FULL"}
    assert during == {rule: analyses or rule == SESSION_RULE for rule in lab.rules}
    if scan_type != "DISCOVERY":
        found = await data("GET", f"/{scan['id']}/alerts")
        # Nobody asked for the alerts of this rule in an active scan.
        assert (SESSION_RULE in {item["pluginId"] for item in found["items"]}) == analyses
    assert untouched(lab)


async def test_a_rule_that_is_off_still_finds_the_session(run_scan, data, lab, account):
    lab.uses_token = True
    lab.alerts = [alert(), alert(SESSION_RULE)]
    rules = [{"pluginId": SESSION_RULE, "alertThreshold": "OFF"}]
    scan = await run_scan(
        preset="CUSTOM",
        customization={"passiveScan": {"rules": rules}},
        authProfileId=await account("BROWSER"),
    )
    assert (scan["status"], told(scan)) == ("COMPLETED", (True, None, 1))
    found = await data("GET", f"/{scan['id']}/alerts")
    assert {item["pluginId"] for item in found["items"]} == {10038}


async def test_the_session_of_an_earlier_use_is_closed_first(run_scan, lab, account):
    """An application that keeps its session number: nothing else would be proven."""
    lab.keeps_sessions = True
    profile = await account("BROWSER", verification={"identityText": None})
    for _ in range(2):
        scan = await run_scan(type="DISCOVERY", authProfileId=profile)
        assert (scan["status"], told(scan)) == ("COMPLETED", (True, None, 1))
        assert lab.signed_in is False
    # Its logout address signs nobody out.
    profile = await account(
        "BROWSER", verification={"identityText": None, "logoutUrl": f"{APP}/bye"}
    )
    scan = await run_scan(type="DISCOVERY", authProfileId=profile)
    assert told(scan)[:2] == (False, "PREVIOUS_SESSION_ACTIVE")


async def test_the_session_is_not_opened_again_after_the_browsers(run_scan, lab, account):
    lab.accepted = 1
    scan = await run_scan(type="DISCOVERY", authProfileId=await account("BROWSER"))
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")
    assert "spider/scanAsUser" not in lab.called


async def test_the_logout_page_is_not_explored(run_scan, data, lab, account):
    lab.pages += [f"{APP}/logout", f"{APP}/logout?next=/", f"{APP}/logout-help"]
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert scan["status"] == "COMPLETED"
    found = await data("GET", f"/{scan['id']}/resources")
    explored = {item["url"] for item in found["items"]}
    assert f"{APP}/logout-help" in explored
    assert not {url for url in explored if url.split("?")[0] == f"{APP}/logout"}


@pytest.mark.parametrize(
    ("changes", "wrong", "reason"),
    [
        ({}, {"password": "not-the-password"}, "LOGIN_FAILED"),
        ({"account_page": f"{PROOF[:-5]}bob"}, {}, "IDENTITY_MISMATCH"),
        ({"proof_is_public": True}, {}, "PROOF_IS_PUBLIC"),
        ({"redirections": {"/login": "https://elsewhere.example/"}}, {}, "OUT_OF_SCOPE"),
        ({"also_visits": ["https://elsewhere.example/x"]}, {}, "OUT_OF_SCOPE"),
    ],
)
async def test_without_a_proven_session_nothing_is_explored(
    run_scan, lab, account, changes, wrong, reason
):
    for name, value in changes.items():
        setattr(lab, name, value)
    scan = await run_scan(type="DISCOVERY", authProfileId=await account(**wrong))
    assert (scan["status"], scan["error"]) == ("FAILED", "SIGN_IN_FAILED")
    assert told(scan)[:2] == (False, reason)
    assert scan["summary"]["partial"] is True
    assert not {"spider/scan", "spider/scanAsUser"} & set(lab.called)
    if "redirections" in changes:
        # Nothing was typed there.
        assert "users/authenticateAsUser" not in lab.called
    lab.signed_in = False
    assert untouched(lab)


# Losing the session


async def test_a_session_that_ends_is_opened_again(run_scan, lab, account, often):
    lab.looks = 3
    lab.hooks["users/authenticateAsUser"] = lambda: setattr(
        lab, "looks", 3 if lab.called.count("users/authenticateAsUser") == 1 else None
    )
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert told(scan) == (True, None, 2)
    assert scan["summary"]["warnings"] == ["SIGNED_IN_AGAIN"]
    assert untouched(lab)


async def test_a_lost_session_stops_the_attack(run_scan, data, lab, account, policy, often):
    lab.looks, lab.accepted, lab.attack_polls = 8, 1, None
    lab.attack_alerts = [alert(risk="High")]
    scan = await run_scan(type="ACTIVE", policyId=await policy(), authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")
    assert told(scan) == (False, "LOGIN_FAILED", 2)
    # What the scan found before is kept. ZAP tried again: it did not sign in again.
    assert scan["summary"]["partial"] is True
    assert "SIGNED_IN_AGAIN" not in scan["summary"]["warnings"]
    assert (await data("GET", f"/{scan['id']}/alerts"))["total"] == 1
    assert untouched(lab)


async def test_a_pasted_session_is_never_opened_again(run_scan, lab, account, often):
    lab.looks = 2
    scan = await run_scan(type="DISCOVERY", authProfileId=await account("MANUAL"))
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")
    assert "users/authenticateAsUser" not in lab.called


async def test_a_session_lost_at_the_very_end_is_not_a_success(run_scan, lab, account):
    """Nobody looked while ZAP worked: the last check decides."""
    lab.looks, lab.accepted = 1, 1
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")


async def test_an_application_that_locks_accounts_is_spared(run_scan, lab, account, often):
    lab.polls = 50
    lab.hooks["users/pollAsUser"] = lambda: setattr(
        lab, "signed_in", lab.called.count("users/pollAsUser") % 2 == 1
    )
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")
    assert lab.called.count("users/authenticateAsUser") == 5


@pytest.mark.parametrize("silence", ["refused", "overloaded", "hangs"])
async def test_an_application_that_stops_answering_is_waited_for(
    run_scan, lab, account, often, monkeypatch, silence
):
    def explored() -> None:
        lab.hooks.clear()
        if silence == "refused":
            lab.failures["users/pollAsUser"] = 5
        elif silence == "overloaded":
            lab.overloaded = 5
        else:
            monkeypatch.setattr(signed_in, "_LOOK_SECONDS", 0.2)
            lab.delays["users/pollAsUser"] = 0.5
            lab.hooks["users/pollAsUser"] = lab.delays.clear

    lab.hooks["spider/status"] = explored
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    # It never lost its session: nobody signed in again.
    assert told(scan) == (True, None, 1)
    assert scan["summary"]["retries"] >= 1
    assert scan["summary"]["warnings"] == []


async def test_an_application_that_never_answers_again_ends_the_scan(
    run_scan, lab, account, often, monkeypatch
):
    monkeypatch.setattr(signed_in, "PATIENCE_SECONDS", 0.1)
    lab.hooks["spider/status"] = lambda: setattr(lab, "overloaded", 1_000)
    scan = await run_scan(type="DISCOVERY", authProfileId=await account())
    assert (scan["status"], scan["error"]) == ("FAILED", "SESSION_LOST")
    assert told(scan) == (False, "TARGET_UNREACHABLE", 1)


async def test_cancelling_while_the_application_does_not_answer(
    zap, data, ready, queue, app, lab, account, often
):
    silent = asyncio.Event()
    loop = asyncio.get_running_loop()

    def explored() -> None:
        lab.overloaded = 1_000_000
        loop.call_soon_threadsafe(silent.set)

    lab.hooks["spider/status"] = explored
    scan = await ready(authProfileId=await account(), type="DISCOVERY")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await asyncio.wait_for(silent.wait(), 20)
    await data("POST", f"/{scan}/cancel")
    await asyncio.wait_for(job, 20)
    assert (await data("GET", f"/{scan}"))["status"] == "CANCELLED"


async def test_cancelling_while_zap_signs_in(zap, data, ready, queue, app, lab, account):
    scan = await ready(authProfileId=await account(), type="DISCOVERY")
    await data("POST", f"/{scan}/start", start_body())
    loop = asyncio.get_running_loop()

    def cancel() -> None:
        asyncio.run_coroutine_threadsafe(data("POST", f"/{scan}/cancel"), loop).result(10)

    lab.hooks["users/authenticateAsUser"] = cancel
    await runner.run_scan(app.state.resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("CANCELLED", None)
    assert "spider/scanAsUser" not in lab.called
    # The session that ZAP had time to open is closed.
    assert untouched(lab)


# The approved script of an AI profile


async def test_an_approved_script_signs_in_without_a_model(run_scan, lab, account):
    profile = await account("AI_ASSISTED", script=SCRIPT)
    names = []
    lab.hooks["users/authenticateAsUser"] = lambda: names.extend(lab.scripts)
    scan = await run_scan(type="DISCOVERY", authProfileId=profile)
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    # Before the browsers of the client spider, and after them.
    assert names == [f"vunlera-{profile}"] * 2
    methods = [b["authMethodName"] for n, b in lab.calls if n.endswith("setAuthenticationMethod")]
    assert methods == ["clientScriptBasedAuthentication"] * 2
    # The script leaves ZAP, and its file is emptied.
    assert lab.scripts == {}
    assert set(lab.files.values()) == {"{}"}
    assert untouched(lab)


async def test_a_script_needs_the_file_transfer(run_scan, lab, account):
    lab.file_transfer = False
    scan = await run_scan(
        type="DISCOVERY", authProfileId=await account("AI_ASSISTED", script=SCRIPT)
    )
    assert (scan["status"], scan["error"]) == ("FAILED", "SIGN_IN_FAILED")
    assert told(scan)[:2] == (False, "NOT_ALLOWED")
    assert lab.files == {}


async def test_an_altered_script_never_reaches_zap(zap, data, ready, queue, app, lab, account, db):
    scan = await ready(type="DISCOVERY", authProfileId=await account("AI_ASSISTED", script=SCRIPT))
    await data("POST", f"/{scan}/start", start_body())
    await db.execute("UPDATE auth_profiles SET script_content = script_content || ' '")
    await runner.run_scan(app.state.resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "SIGN_IN_FAILED")
    assert told(ended)[:2] == (False, "SCRIPT_REFUSED")
    assert lab.files == {}


# Secrets


async def test_nothing_shows_the_password(run_scan, data, lab, account, policy, caplog):
    lab.also_visits = [f"{APP}/welcome?p={PASSWORD}"]
    lab.attack_alerts = [
        alert(url=f"{APP}/a?x={PASSWORD}", evidence=f"value={PASSWORD}", attack=PASSWORD),
        alert(other=f"The page has {PASSWORD} in it", param=PASSWORD),
    ]
    scan = await run_scan(type="ACTIVE", policyId=await policy(), authProfileId=await account())
    assert scan["status"] == "COMPLETED"
    for path in ("", "/alerts", "/resources"):
        assert PASSWORD not in str(await data("GET", f"/{scan['id']}{path}"))
    assert PASSWORD not in caplog.text


# Before the start


@pytest.mark.parametrize(
    ("verdict", "message"), [(None, "Test this profile first"), ("FAILED", "failed")]
)
async def test_only_a_profile_that_was_proven(data, account, lab_issues, verdict, message):
    (issue,) = await lab_issues(authProfileId=await account(verdict=verdict))
    assert issue["field"] == "authProfileId"
    assert message in issue["message"]


async def test_a_profile_must_be_usable_and_of_the_target(api, data, db, account, lab_issues):
    body = {"id": str(uuid4()), "name": "A", "type": "BASELINE"}
    refusal = await api("POST", "", body | {"authProfileId": str(uuid4())})
    assert refusal.status_code == 400

    mine = await account()
    assert await lab_issues(authProfileId=mine) == []
    for change in ("enabled = false", "enabled = true, archived_at = now()", "deleted_at = now()"):
        await db.execute(f"UPDATE auth_profiles SET {change} WHERE id = $1", UUID(mine))
        assert [i["field"] for i in await lab_issues(authProfileId=mine)] == ["authProfileId"]


async def test_the_pages_of_the_profile_must_be_in_the_scope(account, lab_issues):
    (issue,) = await lab_issues(
        authProfileId=await account(verification={"proofUrl": f"{APP}/admin/me"})
    )
    assert "out of the scope" in issue["message"]
    # A scope often excludes the logout page.
    fine = await account(verification={"logoutUrl": f"{APP}/admin/logout"})
    assert await lab_issues(authProfileId=fine) == []


async def test_a_script_must_be_approved(account, lab_issues, db):
    profile = await account("AI_ASSISTED", script=SCRIPT)
    assert await lab_issues(authProfileId=profile) == []
    await db.execute("UPDATE auth_profiles SET script_approved_at = NULL")
    (issue,) = await lab_issues(authProfileId=profile)
    assert "Approve the script" in issue["message"]


async def test_a_profile_that_changed_needs_a_new_scan(zap, data, api, ready, account, db):
    scan = await ready(authProfileId=await account())
    await db.execute("UPDATE auth_profiles SET revision = revision + 1")
    refusal = await api("POST", f"/{scan}/start", start_body())
    assert refusal.status_code == 409
    assert "profile changed" in refusal.json()["error"]["message"]


async def test_tells_what_the_profile_changes(data, account, lab_preview):
    with_form = await lab_preview(authProfileId=await account())
    assert with_form["configuration"]["clientSpider"]["enabled"] is False
    assert [notice["field"] for notice in with_form["notices"]] == ["clientSpider"]
    open_ended = await account("BROWSER", verification={"logoutUrl": None})
    with_browser = await lab_preview(authProfileId=open_ended)
    assert with_browser["configuration"]["clientSpider"]["enabled"] is True
    assert [notice["field"] for notice in with_browser["notices"]] == ["authProfileId"]
