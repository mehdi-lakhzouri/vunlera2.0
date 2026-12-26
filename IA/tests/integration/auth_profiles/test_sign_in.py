"""The sequence of a test, with a stub of ZAP that behaves as observed."""

import asyncio
import json
import threading
import time
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
import redis

from app.modules.auth_profiles import router, runner, signing
from app.modules.auth_profiles.runner import run_test
from tests.integration.auth_profiles.conftest import profile_body
from tests.support.certificate import write_certificate
from tests.support.environment import TEST_REDIS_URL
from tests.support.login_app import PASSWORD, PROOF, SESSION, USERNAME
from tests.support.sign_in_stub import APP, statement, zest
from tests.support.zap_stub import add_on, zap_stub

WRONG = {"username": USERNAME, "password": "not-the-password", "dedicatedAccount": True}
START = {"allowedOrigins": [APP]}


def result(test) -> tuple:
    return test["status"], test["verdict"], test["reason"]


def verification(**changes):
    return {"proofUrl": f"{APP}/account", "loggedInText": PROOF} | changes


@pytest.fixture
def create(data):
    async def post(method="BROWSER", **changes):
        return (await data("POST", "", profile_body(method, **changes)))["id"]

    return post


@pytest.mark.parametrize("method", ["BROWSER", "FORM", "JSON", "HTTP"])
async def test_a_good_password_is_verified_and_a_wrong_one_fails(
    method, create, data, test_profile, lab
):
    profile = await create(method)
    test = await test_profile(profile)
    assert result(test) == ("SUCCEEDED", "VERIFIED", None)
    assert test["observations"]["anonymous"] == {
        "status": 302,
        "loggedInText": False,
        "loggedOutText": None,
        "identityText": None,
    }
    assert test["observations"]["authenticated"]["loggedInText"]
    found = await data("GET", f"/{profile}")
    assert found["status"] == "VERIFIED"
    assert found["verifiedAt"] == test["finishedAt"]
    # Nothing stays in ZAP, neither the context nor the password in the history.
    assert list(lab.contexts) == ["Default Context"]
    assert lab.messages == []

    await data("PUT", f"/{profile}/credentials", WRONG)
    assert (await data("GET", f"/{profile}"))["status"] == "STALE"
    lab.sessions.clear()
    # ZAP answers OK here too.
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")
    assert (await data("GET", f"/{profile}"))["status"] == "FAILED"


async def test_a_pasted_session_is_used_and_kept(create, data, test_profile, lab):
    lab.sessions.add(SESSION)
    cookies = {"cookies": [{"name": "sid", "value": SESSION}], "dedicatedAccount": True}
    profile = await create(
        "MANUAL", credentials=cookies, verification=verification(logoutUrl=f"{APP}/logout")
    )
    assert result(await test_profile(profile))[1] == "VERIFIED"
    assert SESSION in lab.sessions
    assert "users/authenticateAsUser" not in lab.calls
    lab.sessions.clear()  # It expired.
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")


async def test_the_identity_and_the_markers_decide(create, test_profile, lab):
    profile = await create(verification=verification(identityText="alice"))
    assert result(await test_profile(profile))[1] == "VERIFIED"
    other = await create(name="Bob", verification=verification(identityText="bob@"))
    lab.sessions.clear()
    test = await test_profile(other)
    assert result(test) == ("SUCCEEDED", "FAILED", "IDENTITY_MISMATCH")
    assert test["observations"]["authenticated"]["identityText"] is False
    out = await create(name="Out", verification=verification(loggedOutText="Please sign in"))
    lab.sessions.clear()
    lab.page = f"<h1>{PROOF}</h1> Please sign in"
    assert result(await test_profile(out)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")


async def test_a_proof_that_anyone_sees_is_no_proof(create, test_profile, lab):
    lab.proof_is_public = True
    test = await test_profile(await create())
    assert result(test) == ("SUCCEEDED", "INCONCLUSIVE", "PROOF_IS_PUBLIC")
    assert "users/authenticateAsUser" not in lab.calls


async def test_the_session_of_an_earlier_test_proves_nothing(create, data, test_profile, lab):
    lab.renews_sessions = True
    profile = await create()
    assert result(await test_profile(profile))[1] == "VERIFIED"
    await data("PUT", f"/{profile}/credentials", WRONG)
    # ZAP polls with success here: it sent the cookie of the first test.
    expected = ("SUCCEEDED", "INCONCLUSIVE", "PREVIOUS_SESSION_ACTIVE")
    assert result(await test_profile(profile)) == expected


async def test_a_logout_address_closes_the_session(create, data, test_profile, lab):
    lab.renews_sessions = True
    profile = await create(verification=verification(logoutUrl=f"{APP}/logout"))
    first = await test_profile(profile)
    assert first["observations"]["sessionClosed"] is True
    assert result(await test_profile(profile))[1] == "VERIFIED"
    await data("PUT", f"/{profile}/credentials", WRONG)
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")


async def test_an_application_that_keeps_its_session_number(create, data, test_profile, lab):
    """The cookies of the first test open the session of the second one."""
    lab.keeps_sessions = True
    profile = await create(verification=verification(logoutUrl=f"{APP}/logout"))
    for _ in range(3):
        test = await test_profile(profile)
        assert result(test) == ("SUCCEEDED", "VERIFIED", None)
        assert test["observations"]["sessionClosed"] is True
    assert lab.sessions == set()
    # They were closed first, so they do not make a wrong password look right.
    lab.renews_sessions = True
    await data("PUT", f"/{profile}/credentials", WRONG)
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")


async def test_a_session_that_cannot_be_closed_proves_nothing(create, data, test_profile, lab):
    lab.keeps_sessions = lab.renews_sessions = True
    # This address signs nobody out.
    profile = await create(verification=verification(logoutUrl=f"{APP}/bye"))
    assert result(await test_profile(profile))[1] == "VERIFIED"
    await data("PUT", f"/{profile}/credentials", WRONG)
    expected = ("SUCCEEDED", "INCONCLUSIVE", "PREVIOUS_SESSION_ACTIVE")
    assert result(await test_profile(profile)) == expected
    # Not one more sign-in than needed: an application may lock the account.
    assert lab.calls.count("users/authenticateAsUser") == 2


async def test_leaving_the_scope_fails_the_test(create, test_profile, lab):
    lab.also_visits = ["http://elsewhere.test/pixel?token=abc"]
    test = await test_profile(await create())
    assert result(test) == ("SUCCEEDED", "FAILED", "OUT_OF_SCOPE")
    assert test["observations"]["outOfScopeOrigins"] == ["http://elsewhere.test"]


@pytest.mark.parametrize("page", ["<div class='g-recaptcha'>", "<p>Enter your one-time code</p>"])
async def test_a_challenge_is_named_and_not_bypassed(page, create, data, test_profile, lab):
    lab.login_page = page
    profile = await create(credentials=WRONG)
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "CHALLENGE")
    assert lab.calls.count("users/authenticateAsUser") == 1


# The AI


async def test_a_script_is_reviewed_before_it_replaces_the_ai(create, data, api, test_profile, lab):
    profile = await create("AI_ASSISTED")
    first = await test_profile(profile)
    assert result(first)[1] == "VERIFIED"
    assert first["observations"]["usedAi"] is True
    assert lab.scripts == {}

    # Not approved yet, so the next test asks the AI again.
    lab.sessions.clear()
    assert (await test_profile(profile))["observations"]["usedAi"] is True

    script = await data("GET", f"/{profile}/script")
    assert script["status"] == "PENDING_APPROVAL"
    assert (await api("POST", f"/{profile}/script/approve", {"hash": "0" * 64})).status_code == 409
    approved = await data("POST", f"/{profile}/script/approve", {"hash": script["hash"]})
    assert approved["script"]["status"] == "APPROVED"
    assert approved["status"] == "VERIFIED"

    lab.model = None
    lab.sessions.clear()
    lab.calls.clear()
    replayed = await test_profile(profile)
    assert result(replayed)[1] == "VERIFIED"
    assert replayed["observations"]["usedAi"] is False
    assert lab.scripts == {}

    configuration = approved["configuration"]
    longer = await data(
        "PATCH", f"/{profile}", {"configuration": configuration | {"waitSeconds": 9}}
    )
    assert longer["script"]
    moved = configuration | {"loginUrl": f"{APP}/other"}
    assert (await data("PATCH", f"/{profile}", {"configuration": moved}))["script"] is None


async def test_a_dangerous_script_is_never_replayed(create, data, api, test_profile, lab):
    launch, *others = zest()["statements"]
    lab.generated = json.dumps(zest(launch, statement("ZestActionInvoke", script="evil"), *others))
    profile = await create("AI_ASSISTED")
    assert result(await test_profile(profile)) == ("FAILED", None, "SCRIPT_REFUSED")
    assert lab.calls.count("users/authenticateAsUser") == 1
    assert lab.scripts == {}
    assert (await api("GET", f"/{profile}/script")).status_code == 404


async def test_a_script_changed_in_the_database_is_refused(create, data, db, test_profile, lab):
    profile = await create("AI_ASSISTED")
    await test_profile(profile)
    script = await data("GET", f"/{profile}/script")
    await data("POST", f"/{profile}/script/approve", {"hash": script["hash"]})
    await db.execute("UPDATE auth_profiles SET script_content = script_content || ' '")
    lab.calls.clear()
    assert result(await test_profile(profile)) == ("FAILED", None, "SCRIPT_REFUSED")
    assert "script/load" not in lab.calls


async def test_a_missing_model_is_not_a_wrong_password(create, test_profile, lab):
    lab.model = None
    profile = await create("AI_ASSISTED")
    assert result(await test_profile(profile)) == ("FAILED", None, "AI_UNAVAILABLE")
    lab.model = "gives up"
    assert result(await test_profile(profile)) == ("SUCCEEDED", "FAILED", "LOGIN_FAILED")


async def test_a_hint_cannot_hold_the_credentials(create, api, lab):
    for hint in (f"Type {PASSWORD.upper()}", f"The user is {USERNAME}"):
        configuration = {"method": "AI_ASSISTED", "loginUrl": f"{APP}/login", "hint": hint}
        profile = await create("AI_ASSISTED", name=hint, configuration=configuration)
        response = await api("POST", f"/{profile}/tests", START)
        assert response.status_code == 409
        assert PASSWORD.lower() not in response.text.lower()
    assert lab.calls == []


# Failures


async def test_work_of_somebody_else_in_zap_is_never_erased(create, test_profile, lab):
    lab.contexts["Manual review"] = {}
    assert result(await test_profile(await create())) == ("FAILED", None, "ZAP_IN_USE")
    assert list(lab.contexts) == ["Default Context", "Manual review"]
    assert "core/newSession" not in lab.calls


async def test_the_leftovers_of_a_lost_test_are_erased(create, test_profile, lab):
    lab.contexts["vunlera-auth-lost"] = {}
    lab.messages.append({"requestHeader": "x", "responseHeader": "", "responseBody": ""})
    assert result(await test_profile(await create()))[1] == "VERIFIED"


async def test_cleaning_is_tried_again_then_reported(create, test_profile, lab, monkeypatch):
    async def soon(_seconds):
        pass

    monkeypatch.setattr(runner.asyncio, "sleep", soon)
    profile = await create(verification=verification(logoutUrl=f"{APP}/logout"))

    def fail(times):
        # From the sign-in on: the session is also renewed before it.
        return lambda: lab.failures.update({"core/newSession": times})

    lab.hooks["users/authenticateAsUser"] = fail(2)
    assert (await test_profile(profile))["observations"]["zapCleaned"] is True
    lab.hooks["users/authenticateAsUser"] = fail(3)
    test = await test_profile(profile)
    assert result(test)[1] == "VERIFIED"
    assert test["observations"]["zapCleaned"] is False
    lab.hooks.clear()
    assert (await test_profile(profile))["observations"]["zapCleaned"] is True


async def test_failures_of_zap_and_of_the_target(create, test_profile, lab, zap):
    profile = await create()
    lab.failures["core/accessUrl"] = 1
    assert result(await test_profile(profile)) == ("FAILED", None, "TARGET_UNREACHABLE")
    lab.failures["users/newUser"] = 1
    test = await test_profile(profile)
    assert result(test) == ("FAILED", None, "ZAP_ERROR")
    assert test["observations"]["zapCleaned"]
    zap.key = "another-key"
    assert result(await test_profile(profile)) == ("FAILED", None, "ZAP_ERROR")


async def test_an_unknown_certificate_gets_nothing(create, test_profile, db, tmp_path):
    with zap_stub(write_certificate(tmp_path)) as untrusted:
        await db.execute("UPDATE zap_settings SET base_url = $1", untrusted.url)
        assert result(await test_profile(await create()))[2] == "ZAP_ERROR"
        assert untrusted.requests == []


async def test_a_test_is_bounded_in_time(create, test_profile, lab, monkeypatch):
    monkeypatch.setattr(runner, "RUN_SECONDS", 0.5)
    lab.hooks["users/authenticateAsUser"] = lambda: time.sleep(1)
    test = await test_profile(await create())
    assert result(test) == ("TIMED_OUT", None, "TIMED_OUT")


async def test_an_unexpected_error_does_not_leak(create, test_profile, lab, monkeypatch, caplog):
    def explode(*_):
        raise RuntimeError(f"password is {PASSWORD}")

    monkeypatch.setattr(signing, "look", explode)
    assert result(await test_profile(await create())) == ("FAILED", None, "INTERNAL_ERROR")
    assert PASSWORD not in caplog.text


# Cancellation, concurrency and lost workers


async def test_cancelling_a_waiting_test(create, data, api, queue, app, lab):
    profile = await create()
    test = await data("POST", f"/{profile}/tests", START)
    assert (await data("GET", f"/{profile}"))["status"] == "TESTING"
    path = f"/{profile}/tests/{test['id']}"
    assert (await data("POST", f"{path}/cancel"))["status"] == "CANCELLED"
    assert (await api("POST", f"{path}/cancel")).status_code == 409
    await run_test(app.state.resources, queue.pop())
    assert lab.calls == []
    assert (await data("GET", f"/{profile}"))["status"] == "NOT_TESTED"


@pytest.mark.parametrize("how", ["cancel", "cancel-tests", "disable", "archive", "delete"])
async def test_a_running_test_stops_and_its_verdict_is_dropped(
    how, create, data, api, queue, app, db, lab
):
    profile = await create()
    test = await data("POST", f"/{profile}/tests", START)
    started, resume = asyncio.Event(), threading.Event()
    loop = asyncio.get_running_loop()

    def wait() -> None:
        loop.call_soon_threadsafe(started.set)
        resume.wait(10)

    lab.hooks["users/authenticateAsUser"] = wait
    running = asyncio.create_task(run_test(app.state.resources, queue.pop()))
    await started.wait()
    assert (await data("GET", f"/{profile}/tests/{test['id']}"))["step"] == "SIGNING_IN"
    match how:
        case "cancel":
            await data("POST", f"/{profile}/tests/{test['id']}/cancel")
        case "cancel-tests":
            assert (await data("POST", "/cancel-tests"))["count"] == 1
        case "delete":
            await data("DELETE", f"/{profile}")
        case _:
            await data("POST", f"/{profile}/{how}")
    resume.set()
    await running
    row = await db.fetchrow("SELECT status, verdict, finished_at FROM auth_profile_tests")
    assert (row["status"], row["verdict"]) == ("CANCELLED", None)
    assert row["finished_at"]
    assert "users/pollAsUser" not in lab.calls
    assert list(lab.contexts) == ["Default Context"]


async def test_one_test_at_a_time(create, data, api, queue, app, lab):
    profile = await create()
    answers = await asyncio.gather(*(api("POST", f"/{profile}/tests", START) for _ in range(5)))
    assert sorted(answer.status_code for answer in answers) == [202, 409, 409, 409, 409]
    other = await create(name="Other")
    await data("POST", f"/{other}/tests", START)
    # Two workers, and a broker that delivers one of them twice.
    identifiers = [*queue, queue[0]]
    await asyncio.gather(*(run_test(app.state.resources, one) for one in identifiers))
    assert lab.calls.count("users/authenticateAsUser") == 2
    verdicts = {(await data("GET", f"/{one}"))["lastTest"]["status"] for one in (profile, other)}
    assert verdicts == {"SUCCEEDED"}


async def test_zap_is_not_shared(create, data, queue, app, db, lab):
    profile = await create()
    test = await data("POST", f"/{profile}/tests", START)
    until = datetime.now(UTC) + timedelta(seconds=0.5)
    await db.execute("UPDATE auth_profile_tests SET authorized_until = $1", until)
    with redis.Redis.from_url(TEST_REDIS_URL) as client:
        client.set("vunlera-ai:zap-session", "somebody else", ex=30)
        await run_test(app.state.resources, queue.pop())
        client.delete("vunlera-ai:zap-session")
    assert result(await data("GET", f"/{profile}/tests/{test['id']}"))[2] == "ZAP_BUSY"
    assert lab.calls == []


@pytest.mark.parametrize(
    ("change", "status"),
    [
        ("authorized_until = now() - interval '1 minute'", "QUEUED"),
        ("status = 'RUNNING', started_at = now() - interval '10 minutes'", "RUNNING"),
    ],
)
async def test_a_lost_worker_does_not_block_the_profile(
    change, status, create, data, queue, db, test_profile
):
    profile = await create()
    await data("POST", f"/{profile}/tests", START)
    queue.clear()
    await db.execute(f"UPDATE auth_profile_tests SET {change}")
    found = await data("GET", f"/{profile}")
    assert found["status"] == "NOT_TESTED"
    assert result(found["lastTest"]) == ("TIMED_OUT", None, "WORKER_LOST")
    assert result(await test_profile(profile))[1] == "VERIFIED"


async def test_a_broker_that_is_down_is_reported(create, data, api, monkeypatch):
    profile = await create()

    def refuse(_):
        raise ConnectionError

    monkeypatch.setattr(router, "_enqueue", refuse)
    assert (await api("POST", f"/{profile}/tests", START)).status_code == 503
    assert (await data("GET", f"/{profile}"))["lastTest"]["status"] == "FAILED"


async def test_attempts_are_limited(create, api, test_profile):
    profile = await create(credentials=WRONG)
    for _ in range(5):
        await test_profile(profile)
    response = await api("POST", f"/{profile}/tests", START)
    assert response.status_code == 409
    assert "5 tests" in response.json()["error"]["message"]


# What must be true when it starts


async def test_what_was_authorized_is_checked_again_by_the_worker(
    create, data, queue, app, db, lab
):
    profile = await create()
    for change, reason in (
        ("UPDATE auth_profile_tests SET authorized_until = now()", "AUTHORIZATION_EXPIRED"),
        ("UPDATE auth_profiles SET enabled = false", "NOT_ALLOWED"),
        ("UPDATE auth_profiles SET revision = revision + 1", "NOT_ALLOWED"),
        ("UPDATE auth_profile_tests SET allowed_origins = '[]'", "NOT_ALLOWED"),
        (
            """UPDATE auth_profile_tests SET allowed_origins = '["https://other.test"]'""",
            "NOT_ALLOWED",
        ),
        ("UPDATE zap_settings SET enabled = false", "NOT_ALLOWED"),
    ):
        await db.execute("UPDATE auth_profiles SET enabled = true")
        test = await data("POST", f"/{profile}/tests", START)
        where = " WHERE finished_at IS NULL" if "auth_profile_tests" in change else ""
        await db.execute(change + where)
        await run_test(app.state.resources, queue.pop())
        stored = await db.fetchval(
            "SELECT reason FROM auth_profile_tests WHERE id = $1", test["id"]
        )
        assert stored == reason, change
    assert lab.calls == []


async def test_no_test_starts_during_a_scan(create, api, data, db, place):
    profile = await create()
    await db.execute(
        "INSERT INTO scans (id, project_id, target_id, name, type, preset, status,"
        " effective_configuration, configuration_hash, validated_at, authorized_until,"
        " queued_at) VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'Scan',"
        " 'BASELINE', 'FAST', 'QUEUED', '{}', 'x', now(), now(), now())"
    )
    try:
        refusal = await api("POST", f"/{profile}/tests", START)
        assert refusal.status_code == 409
        assert "runs a scan" in refusal.json()["error"]["message"]
        # A scan that no worker took does not block them for ever.
        await db.execute("UPDATE scans SET queued_at = now() - interval '1 hour'")
        assert (await data("POST", f"/{profile}/tests", START))["status"] == "QUEUED"
    finally:
        await db.execute("DELETE FROM scans")


async def test_puts_zap_back_in_order_after_a_scan(create, test_profile, db, lab):
    """Here ZAP cannot: the test does not use it."""
    left = {"mode": "standard", "options": {"spider.MaxDepth": "5"}, "rules": {}}
    await db.execute("UPDATE zap_settings SET borrowed = $1", json.dumps(left))
    test = await test_profile(await create())
    assert (test["status"], test["reason"]) == ("FAILED", "ZAP_ERROR")
    assert "spider/stopAllScans" in lab.calls
    assert "users/authenticateAsUser" not in lab.calls
    assert await db.fetchval("SELECT borrowed FROM zap_settings")


async def test_nothing_starts_outside_the_scope(create, api, lab):
    profile = await create()
    other = "https://customer.example"
    outside = await api("POST", f"/{profile}/tests", {"allowedOrigins": [other]})
    assert outside.status_code == 400
    elsewhere = await create(
        name="Elsewhere", configuration={"method": "BROWSER", "loginUrl": f"{other}/login"}
    )
    response = await api("POST", f"/{elsewhere}/tests", START)
    assert response.json()["error"]["details"][0]["field"] == "configuration.loginUrl"
    over = START | {"authorizedUntil": "2020-01-01T00:00:00Z"}
    assert (await api("POST", f"/{profile}/tests", over)).status_code == 409
    assert lab.calls == []


async def test_two_targets_use_their_own_origins_without_reconfiguration(data, test_profile, lab):
    for origin in (APP, "http://second.lab:8080"):
        target = str(uuid4())
        body = profile_body(
            configuration={"method": "BROWSER", "loginUrl": f"{origin}/login"},
            verification=verification(proofUrl=f"{origin}/account", logoutUrl=f"{origin}/logout"),
        )
        profile = await data("POST", "", body, target=target)
        test = await test_profile(profile["id"], target=target, origins=[origin])
        assert result(test) == ("SUCCEEDED", "VERIFIED", None)
    assert lab.calls.count("users/authenticateAsUser") == 2


async def test_a_change_of_scope_or_of_zap_makes_a_verdict_stale(create, data, db, test_profile):
    profile = await create()
    await test_profile(profile)
    assert (await data("GET", f"/{profile}"))["status"] == "VERIFIED"
    assert (await data("GET", f"/{profile}", scope=2))["status"] == "STALE"
    assert (await data("GET", status="STALE", scope=2))["total"] == 1
    await db.execute("UPDATE zap_settings SET version = '2.18.0'")
    assert (await data("GET", f"/{profile}"))["status"] == "STALE"
    await db.execute("UPDATE zap_settings SET version = '2.17.1'")
    old = "UPDATE auth_profile_tests SET finished_at = now() - interval '31 days'"
    await db.execute(old)
    assert (await data("GET", f"/{profile}"))["status"] == "STALE"


async def test_history(create, data, test_profile):
    profile = await create()
    tests = [await test_profile(profile) for _ in range(3)]
    page = await data("GET", f"/{profile}/tests", limit=2)
    assert page["total"] == 3
    assert [test["id"] for test in page["items"]] == [tests[2]["id"], tests[1]["id"]]


# Capabilities


async def test_capabilities_tell_what_is_missing(data, db, app):
    found = await data("GET", "/capabilities")
    assert found["blockers"] == []
    assert all(method["available"] for method in found["methods"])

    await db.execute(
        "UPDATE zap_settings SET add_ons = $1",
        json.dumps([add_on(name) for name in ("authhelper", "selenium", "zest")]),
    )
    methods = {m["method"]: m for m in (await data("GET", "/capabilities"))["methods"]}
    assert methods["AI_ASSISTED"]["missingAddOns"] == ["llm"]
    assert not methods["AI_ASSISTED"]["available"]
    assert methods["BROWSER"]["available"]


async def test_disabled_zap_blocks_all_methods(create, data, api, db):
    profile = await create()
    await db.execute("UPDATE zap_settings SET enabled = false")
    found = await data("GET", "/capabilities")
    assert found["blockers"] == ["ZAP_NOT_READY"]
    assert not any(method["available"] for method in found["methods"])
    assert (await api("POST", f"/{profile}/tests", START)).status_code == 409


async def test_only_ai_requires_file_transfer(create, api, data, lab, queue, app):
    profile = await create("AI_ASSISTED")
    lab.file_transfer = False
    found = await data("GET", "/capabilities")
    assert found["blockers"] == []
    methods = {m["method"]: m for m in found["methods"]}
    assert methods["AI_ASSISTED"]["blockers"] == ["SCRIPT_TRANSFER_DISABLED"]
    assert methods["BROWSER"]["available"]
    assert (await api("POST", f"/{profile}/tests", START)).status_code == 409
    lab.file_transfer = True
    test = await data("POST", f"/{profile}/tests", START)
    lab.file_transfer = False
    await run_test(app.state.resources, queue.pop())
    assert result(await data("GET", f"/{profile}/tests/{test['id']}"))[2] == "NOT_ALLOWED"
    assert "users/authenticateAsUser" not in lab.calls
    assert lab.files == {}


async def test_no_secret_leaves_the_encrypted_column(
    create, data, api, db, zap, test_profile, caplog
):
    profile = await create("AI_ASSISTED")
    await test_profile(profile)
    texts = [(await api("GET", f"/{profile}{path}")).text for path in ("", "/tests", "/script")]
    texts += [str(row) for row in await db.fetch("SELECT * FROM auth_profile_tests")]
    texts += [str(row) for row in await db.fetch("SELECT * FROM auth_profiles")]
    # Addresses end up in access logs.
    texts += [path for path, _ in zap.requests]
    texts.append(caplog.text)
    assert all(PASSWORD not in text for text in texts)
