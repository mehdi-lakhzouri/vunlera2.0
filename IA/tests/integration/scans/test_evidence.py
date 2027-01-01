"""The requests and the answers behind the findings: what is read, kept, told and erased."""

import json
from uuid import UUID, uuid4

import pytest

from app.modules.findings import evidence
from app.modules.scans import exchanges, runner
from tests.integration.scans.conftest import (
    ACTIVE_RULE,
    APP,
    PASSIVE_RULE,
    borrowed,
    untouched,
)
from tests.integration.scans.test_import import body, instance, reported
from tests.support.login_app import PASSWORD
from tests.support.scan_stub import APP as LAB
from tests.support.scan_stub import SECRET, alert
from tests.support.tokens import bearer, service_token


def message(url: str = f"{LAB}/", answer: str = "<p>Hello</p>", **changed: str) -> dict[str, str]:
    """As ZAP tells it."""
    return {
        "timestamp": "1798362000000",
        "rtt": "42",
        "requestHeader": f"GET {url} HTTP/1.1\r\nHost: app.lab:3000\r\n"
        f"Cookie: sid={SECRET}\r\n\r\n",
        "requestBody": "",
        "responseHeader": "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n",
        "responseBody": answer,
    } | changed


# From ZAP


async def test_a_scan_keeps_the_exchange_of_an_alert(run_scan, proofs, lab, data):
    lab.alerts = [alert(987, f"{LAB}/about", evidence="Hello", messageId="31")]
    lab.history = {"31": message(f"{LAB}/about?token={SECRET}")}
    scan = await run_scan()
    found = await proofs()
    [raised] = (await data("GET", f"/{scan['id']}/alerts"))["items"]
    sha256 = found["items"][0]["exchanges"][0].pop("sha256")
    assert len(sha256) == 64
    assert found == {
        "items": [
            {
                "alertId": raised["id"],
                "scan": {
                    "id": scan["id"],
                    "name": "Weekly",
                    "type": "BASELINE",
                    "status": "COMPLETED",
                    "partial": False,
                    "imported": False,
                },
                "seenAt": scan["finishedAt"],
                "title": "Rule 987",
                "severity": "MEDIUM",
                "confidence": "HIGH",
                "url": f"{LAB}/about",
                "method": "GET",
                "param": None,
                "completeness": "COMPLETE",
                "attack": None,
                "evidence": "Hello",
                "details": None,
                "exchanges": [
                    {
                        "kind": "OBSERVED",
                        "requestHead": f"GET {LAB}/about?token=*** HTTP/1.1\n"
                        "Host: app.lab:3000\nCookie: sid=***",
                        "requestBody": None,
                        "statusCode": 200,
                        "responseHead": "HTTP/1.1 200 OK\nContent-Type: text/html",
                        "responseBody": "<p>Hello</p>",
                        "responseLength": 12,
                        "truncated": False,
                        "sentAt": "2026-12-27T09:00:00Z",
                        "durationMs": 42,
                        "intact": True,
                    }
                ],
            }
        ],
        "total": 1,
    }


async def test_it_reads_the_history_and_sends_nothing(run_scan, proofs, lab, db):
    lab.alerts = [alert(messageId="31")]
    lab.history = {"31": message()}
    await run_scan()
    assert (await proofs())["total"] == 1
    called = lab.called
    # Once ZAP is stopped, and before it forgets everything.
    read = called.index("core/message")
    assert called[:read].count("spider/stopAllScans") >= 1
    assert "core/newSession" in called[read:]
    after = {"core/accessUrl", "core/sendRequest", "spider/scan", "clientSpider/scan", "ascan/scan"}
    assert not after & set(called[read:])
    assert untouched(lab)
    assert await borrowed(db) is None


async def test_an_attack_keeps_what_it_started_from(run_scan, policy, proofs, lab):
    lab.attack_alerts = [
        alert(
            ACTIVE_RULE,
            f"{LAB}/api/items?q=1",
            param="q",
            attack="<b>",
            messageId="40",
            sourceMessageId="7",
        )
    ]
    lab.history = {
        "7": message(f"{LAB}/api/items?q=1", "nothing"),
        "40": message(f"{LAB}/api/items?q=<b>", "found <b>"),
    }
    await run_scan(type="ACTIVE", policyId=await policy())
    [proof] = (await proofs())["items"]
    assert proof["attack"] == "<b>"
    assert [(e["kind"], e["responseBody"]) for e in proof["exchanges"]] == [
        ("OBSERVED", "found <b>"),
        ("ORIGINAL", "nothing"),
    ]


async def test_what_an_attack_changed_in_a_long_page_is_kept(run_scan, policy, proofs, lab):
    menu, footer = "<li>menu</li>" * 6_000, "<li>footer</li>" * 6_000
    lab.attack_alerts = [
        alert(ACTIVE_RULE, f"{LAB}/?q=1", attack="1 AND 1=1", messageId="40", sourceMessageId="7")
    ]
    lab.history = {
        "7": message(answer=f"{menu}<p>0 rows</p>{footer}"),
        "40": message(answer=f"{menu}<p>42 rows</p>{footer}"),
    }
    await run_scan(type="ACTIVE", policyId=await policy())
    [proof] = (await proofs())["items"]
    attack, original = proof["exchanges"]
    assert "<p>42 rows</p>" in attack["responseBody"]
    assert "<p>0 rows</p>" in original["responseBody"]
    assert attack["truncated"]
    assert attack["intact"]


async def test_three_examples_of_a_finding_in_each_scan(run_scan, proofs, lab):
    # The same header is missing on every page.
    for _ in range(2):
        lab.alerts = [alert(url=f"{LAB}/{n}", messageId=str(n)) for n in range(1, 8)]
        lab.history = {str(n): message(f"{LAB}/{n}") for n in range(1, 8)}
        await run_scan(preset="FAST")
        assert lab.called.count("core/message") == 3
        lab.calls.clear()
    found = await proofs(limit=20)
    # The others say nothing that a person could check.
    assert found["total"] == 6
    assert {item["completeness"] for item in found["items"]} == {"COMPLETE"}
    assert len((await proofs(limit=4, page=2))["items"]) == 2


async def test_every_attack_of_a_finding_is_kept(run_scan, policy, proofs, lab):
    """Each one sent something else: three of them would not tell about the others."""
    url = f"{LAB}/api/items?q=1"
    lab.attack_alerts = [
        alert(ACTIVE_RULE, url, param="q", attack=f"<{n}>", messageId=str(n), sourceMessageId="99")
        for n in range(1, 8)
    ]
    lab.history = {str(n): message(url, f"found <{n}>") for n in range(1, 8)}
    lab.history["99"] = message(url, "nothing")
    await run_scan(type="ACTIVE", policyId=await policy())
    found = await proofs(limit=20)
    told = {
        proof["attack"]: [exchange["responseBody"] for exchange in proof["exchanges"]]
        for proof in found["items"]
    }
    # Each one with its own answer.
    assert told == {f"<{n}>": [f"found <{n}>", "nothing"] for n in range(1, 8)}


async def test_every_finding_comes_before_a_second_example(run_scan, lab, db, monkeypatch):
    monkeypatch.setattr(evidence, "_MAX_ALERTS", 2)
    # The rule 10038 is about the whole site, and 987 about one page.
    lab.alerts = [alert(url=f"{LAB}/{n}", risk="High", messageId=str(n)) for n in (1, 2, 3)]
    lab.alerts.append(alert(987, f"{LAB}/4", risk="Low", messageId="4"))
    lab.history = {str(n): message(f"{LAB}/{n}") for n in range(1, 5)}
    await run_scan()
    kept = await db.fetch(
        "SELECT a.plugin_id FROM finding_evidence JOIN scan_alerts a ON a.id = scan_alert_id"
    )
    assert {row["plugin_id"] for row in kept} == {10038, 987}


async def test_the_most_serious_first(run_scan, lab, db, monkeypatch):
    monkeypatch.setattr(evidence, "_MAX_ALERTS", 2)
    risks = ("Informational", "High", "Low", "High")
    lab.alerts = [
        alert(987, f"{LAB}/{n}", risk=risk, messageId=str(n + 1)) for n, risk in enumerate(risks)
    ]
    lab.history = {str(n + 1): message(f"{LAB}/{n}") for n in range(4)}
    await run_scan()
    kept = await db.fetch(
        "SELECT a.risk FROM finding_evidence JOIN scan_alerts a ON a.id = scan_alert_id"
    )
    assert [row["risk"] for row in kept] == ["HIGH", "HIGH"]


async def test_no_secret_is_kept(run_scan, account, lab, db):
    lab.alerts = [alert(evidence=PASSWORD, messageId="31")]
    lab.history = {
        "31": message(
            answer=f"Welcome {PASSWORD}, <input name=csrf value={SECRET}> bob@example.com",
            requestBody=f"user=bob&password={PASSWORD}",
            responseHeader=f"HTTP/1.1 200 OK\r\nSet-Cookie: sid={SECRET}; HttpOnly\r\n\r\n",
        )
    }
    scan = await run_scan(authProfileId=await account())
    assert scan["status"] == "COMPLETED"
    [row] = await db.fetch("SELECT e::text AS content FROM finding_evidence e")
    assert "Welcome" in row["content"]
    assert "HttpOnly" in row["content"]
    for secret in (PASSWORD, SECRET, "bob@example.com"):
        assert secret not in row["content"]


async def test_a_session_id_that_a_rule_quotes_alone(run_scan, proofs, lab, db):
    # As the passive rule "Session ID in URL Rewrite" does.
    session = "Made0Up1ForThisTest2"
    url = f"{LAB}/socket.io/?EIO=4&sid={session}"
    lab.alerts = [
        alert(987, url, evidence=session, other=f"Seen: {session}", messageId="31", param="sid")
    ]
    lab.history = {"31": message(url, answer="ok")}
    await run_scan()
    [proof] = (await proofs())["items"]
    assert (proof["evidence"], proof["details"], proof["param"]) == ("***", "Seen: ***", "sid")
    assert proof["completeness"] == "COMPLETE"
    for table in ("scan_alerts", "finding_evidence", "findings", "scan_resources"):
        assert session not in str([dict(row) for row in await db.fetch(f"SELECT * FROM {table}")])


async def test_what_is_out_of_the_scope_is_not_kept(run_scan, proofs, lab, db):
    lab.alerts = [alert(messageId="31", sourceMessageId="32", evidence="x")]
    lab.history = {
        "31": message("http://elsewhere.example/"),
        "32": message(f"{LAB}/admin/users"),
    }
    await run_scan()
    assert await db.fetchval("SELECT count(*) FROM finding_evidence") == 0
    [proof] = (await proofs())["items"]
    assert (proof["completeness"], proof["exchanges"]) == ("PARTIAL", [])


# What fails costs nothing else


async def test_a_message_that_zap_lost(run_scan, proofs, lab):
    """Another alert of the same finding shows it instead."""
    lab.alerts = [alert(url=f"{LAB}/{n}", messageId=str(n)) for n in range(1, 8)]
    lab.history = {str(n): message(f"{LAB}/{n}") for n in range(3, 8)}
    scan = await run_scan()
    assert (scan["status"], scan["summary"]["warnings"]) == ("COMPLETED", [])
    assert [proof["url"] for proof in (await proofs())["items"]] == [
        f"{LAB}/{n}" for n in (3, 4, 5)
    ]


async def test_a_message_that_zap_cannot_read(run_scan, proofs, lab):
    """Its database fails on this one, every time: it does not hold the others."""
    lab.alerts = [alert(url=f"{LAB}/{n}", messageId=str(n)) for n in (1, 2)]
    lab.history = {str(n): message(f"{LAB}/{n}") for n in (1, 2)}

    def broken() -> None:
        lab.failures["core/message"] = int(lab.calls[-1][1]["id"] == "1")

    lab.hooks["core/message"] = broken
    scan = await run_scan()
    assert (scan["status"], scan["summary"]["warnings"]) == ("COMPLETED", [])
    assert [proof["url"] for proof in (await proofs())["items"]] == [f"{LAB}/2"]
    assert [call["id"] for name, call in lab.calls if name == "core/message"] == ["1"] * 3 + ["2"]
    assert untouched(lab)


@pytest.mark.parametrize("number", ["", "0", "-1", "x", "9" * 30])
async def test_an_alert_without_a_message(run_scan, findings, proofs, lab, number):
    lab.alerts = [alert(messageId=number)]
    assert (await run_scan())["status"] == "COMPLETED"
    assert (await findings())["total"] == 1
    # Neither the scanner nor the history tell anything about it.
    assert await proofs() == {"items": [], "total": 0}


@pytest.mark.parametrize("trouble", ["hang_ups", "failures"])
async def test_a_question_without_an_answer_is_asked_again(run_scan, proofs, lab, db, trouble):
    lab.alerts = [alert(url=f"{LAB}/{n}", messageId=str(n)) for n in (1, 2, 3)]
    lab.history = {str(n): message(f"{LAB}/{n}") for n in (1, 2, 3)}
    setattr(lab, trouble, {"core/message": 2})
    scan = await run_scan()
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert (scan["summary"]["retries"], scan["summary"]["warnings"]) == (2, [])
    found = await proofs()
    assert [len(proof["exchanges"]) for proof in found["items"]] == [1, 1, 1]
    assert untouched(lab)
    assert await borrowed(db) is None


async def test_an_exchange_that_cannot_be_masked_is_not_kept(
    run_scan, findings, lab, db, monkeypatch
):
    lab.alerts = [alert(messageId="31")]
    lab.history = {"31": message()}

    def fail(*_, **__):
        raise RuntimeError(SECRET)

    monkeypatch.setattr(exchanges, "mask_body", fail)
    scan = await run_scan()
    assert (scan["status"], scan["summary"]["alerts"]["medium"]) == ("COMPLETED", 1)
    assert (await findings())["total"] == 1
    assert await db.fetchval("SELECT count(*) FROM finding_evidence") == 0
    assert untouched(lab)
    assert await borrowed(db) is None


async def test_an_exchange_that_postgresql_refuses_does_not_cost_the_others(
    run_scan, proofs, lab, db, monkeypatch
):
    lab.alerts = [alert(url=f"{LAB}/{n}", messageId=str(n)) for n in (1, 2, 3)]
    lab.history = {str(n): message(f"{LAB}/{n}") for n in (1, 2, 3)}
    real = evidence.row_of

    def wrong(example, *args):
        row = real(example, *args)
        if row and example.raised.message_id == 2:
            row["status_code"] = 99_999
        return row

    monkeypatch.setattr(evidence, "row_of", wrong)
    scan = await run_scan()
    assert (scan["status"], scan["summary"]["warnings"]) == ("COMPLETED", [])
    assert [proof["url"] for proof in (await proofs())["items"]] == [f"{LAB}/1", f"{LAB}/3"]
    assert untouched(lab)
    assert await borrowed(db) is None


async def test_a_purged_scan_leaves_nothing(zap, lab, data, ready, queue, app, db):
    lab.alerts = [alert(messageId="31")]
    lab.history = {"31": message()}
    await ready()
    assert await data("DELETE") == {"count": 1}
    await runner.run_scan(app.state.resources, uuid4())
    assert await db.fetchval("SELECT count(*) FROM finding_evidence") == 0


# From a report


def with_messages(url: str = f"{APP}/a?id=1", **fields: str) -> dict:
    return instance(
        url,
        **{
            "request-header": f"GET {url} HTTP/1.1\r\nAuthorization: Bearer {SECRET}\r\n\r\n",
            "request-body": "",
            "response-header": "HTTP/1.1 200 OK\r\nX-Powered-By: PHP\r\n\r\n",
            "response-body": "Hello",
        }
        | fields,
    )


async def test_a_report_with_its_messages(data, proofs):
    listed = [with_messages(f"{APP}/{n}") for n in range(5)]
    await data("POST", "/import", body(reported(PASSIVE_RULE, *listed)))
    found = await proofs()
    assert found["total"] == 3
    [kept] = found["items"][0]["exchanges"]
    assert len(kept.pop("sha256")) == 64
    assert kept == {
        "kind": "OBSERVED",
        "requestHead": f"GET {APP}/0 HTTP/1.1\nAuthorization: Bearer ***",
        "requestBody": None,
        "statusCode": 200,
        "responseHead": "HTTP/1.1 200 OK\nX-Powered-By: PHP",
        "responseBody": "Hello",
        "responseLength": 5,
        "truncated": False,
        # The report does not tell them.
        "sentAt": None,
        "durationMs": None,
        "intact": True,
    }


async def test_every_attack_of_a_report_is_kept(data, proofs):
    listed = [with_messages(f"{APP}/a?id={n}", attack=f"<{n}>", param="id") for n in range(5)]
    await data("POST", "/import", body(reported(ACTIVE_RULE, *listed)))
    assert [p["completeness"] for p in (await proofs())["items"]] == ["COMPLETE"] * 5


async def test_a_report_without_messages_is_still_a_report(data, proofs):
    await data("POST", "/import", body(reported(PASSIVE_RULE, instance(evidence="PHP"))))
    [proof] = (await proofs())["items"]
    assert (proof["completeness"], proof["evidence"]) == ("PARTIAL", "PHP")


@pytest.mark.parametrize("head", ["nonsense", f"GET {APP}/admin/users HTTP/1.1\r\n\r\n"])
async def test_a_message_of_a_report_that_cannot_be_kept(data, proofs, db, head):
    listed = with_messages(**{"request-header": head, "evidence": "x"})
    await data("POST", "/import", body(reported(PASSIVE_RULE, listed)))
    assert (await proofs())["items"][0]["exchanges"] == []


# What is told, and to whom


async def test_the_evidence_of_another_project_does_not_exist(data, findings, client):
    await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages())))
    [finding] = (await findings())["items"]
    path = f"/{finding['id']}/evidence"
    assert (await findings(path))["total"] == 1
    await findings(path, project=str(uuid4()), status=404)
    await findings(path, project=None, status=400)
    await findings(f"/{uuid4()}/evidence", status=404)
    await findings(path, limit=21, status=400)
    assert (await client.get(f"/api/v1/findings{path}")).status_code == 401


async def test_the_exchanges_come_first(data, proofs):
    await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages())))
    # Newer, and it only has what ZAP wrote. The last one has nothing.
    later = body(reported(PASSIVE_RULE, instance(evidence="x"), instance()))
    later["report"]["created"] = "2026-12-26T10:00:00Z"
    await data("POST", "/import", later)
    found = await proofs()
    assert [item["completeness"] for item in found["items"]] == ["COMPLETE", "PARTIAL"]


@pytest.mark.parametrize(
    "change",
    [
        "response_body = 'changed'",
        "request_head = request_head || ' '",
        "status_code = 500",
        "sent_at = now()",
        "kind = 'ORIGINAL'",
        "sha256 = repeat('0', 64)",
    ],
)
async def test_a_change_after_the_collection_is_told(data, proofs, db, change):
    await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages())))
    [before] = (await proofs())["items"][0]["exchanges"]
    assert before["intact"]
    await db.execute(f"UPDATE finding_evidence SET {change}")
    [after] = (await proofs())["items"][0]["exchanges"]
    assert not after["intact"]


async def test_an_exchange_moved_to_another_alert_is_told(data, proofs, db):
    listed = with_messages(), instance(f"{APP}/b")
    await data("POST", "/import", body(reported(PASSIVE_RULE, *listed)))
    await db.execute(
        "UPDATE finding_evidence SET scan_alert_id = "
        "(SELECT id FROM scan_alerts WHERE id <> scan_alert_id)"
    )
    told = [e["intact"] for item in (await proofs())["items"] for e in item["exchanges"]]
    assert told == [False]


async def test_the_evidence_of_one_scan(data, proofs):
    scans = [
        await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages())))
        for _ in range(2)
    ]
    assert (await proofs())["total"] == 2
    for scan in scans:
        found = await proofs(scanId=scan["id"])
        assert found["total"] == 1
        assert found["items"][0]["scan"]["id"] == scan["id"]
    assert await proofs(scanId=str(uuid4())) == {"items": [], "total": 0}


async def test_the_evidence_of_one_occurrence(data, findings, proofs):
    await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages(), instance())))
    [finding] = (await findings())["items"]
    seen = (await findings(f"/{finding['id']}/occurrences"))["items"]
    [shown] = (await proofs())["items"]
    # The other one has nothing to show, which is not a mistake.
    counts = {o["alertId"]: (await proofs(alertId=o["alertId"]))["total"] for o in seen}
    assert len(counts) == 2
    assert counts.pop(shown["alertId"]) == 1
    assert list(counts.values()) == [0]


async def test_the_findings_by_their_evidence(client, data, findings, place):
    listed = {
        # The best of the alerts counts.
        "/complete": [with_messages(f"{APP}/complete"), instance(f"{APP}/complete")],
        "/partial": [instance(f"{APP}/partial", evidence="x")],
        "/none": [instance(f"{APP}/none")],
    }
    everything = [alert for alerts in listed.values() for alert in alerts]
    await data("POST", "/import", body(reported(ACTIVE_RULE, *everything)))
    assert (await findings())["total"] == 3
    for path in listed:
        wanted = path[1:].upper()
        found = await findings(evidence=wanted)
        assert [item["url"] for item in found["items"]] == [APP + path]
        assert found["total"] == 1
        stats = await client.post(
            "/api/v1/findings/stats",
            json={"targetIds": [place["targetId"]], "evidence": wanted},
            headers=bearer(service_token(projectId=place["projectId"])),
        )
        assert stats.json()["data"]["total"] == 1
    await findings(evidence="FALSE_POSITIVE", status=400)


async def test_the_new_findings_and_those_seen_again(data, findings):
    again, once = instance(f"{APP}/again"), instance(f"{APP}/once")
    # Twice in one scan is not seen again.
    await data("POST", "/import", body(reported(ACTIVE_RULE, again, once, once)))
    await data("POST", "/import", body(reported(ACTIVE_RULE, again)))
    for tracking, path in (("NEW", "/once"), ("RECURRING", "/again")):
        [found] = (await findings(tracking=tracking))["items"]
        assert (found["url"], found["tracking"]) == (APP + path, tracking)
    await findings(tracking="FIXED", status=400)


async def test_the_other_routes_did_not_change(data, findings):
    scan = await data("POST", "/import", body(reported(PASSIVE_RULE, with_messages())))
    [raw] = (await data("GET", f"/{scan['id']}/alerts"))["items"]
    [finding] = (await findings())["items"]
    [seen] = (await findings(f"/{finding['id']}/occurrences"))["items"]
    for told in (raw, finding, seen):
        assert not {"exchanges", "completeness"} & set(told)
    assert SECRET not in json.dumps([raw, finding, seen])


async def test_it_is_erased_with_its_target(data, db, place):
    for target in (place["targetId"], str(uuid4())):
        sent = body(reported(PASSIVE_RULE, with_messages()))
        await data("POST", "/import", sent, target=target)
    assert await db.fetchval("SELECT count(*) FROM finding_evidence") == 2
    assert await data("DELETE") == {"count": 1}
    [left] = await db.fetch(
        "SELECT s.target_id FROM finding_evidence e JOIN scan_alerts a ON a.id = e.scan_alert_id"
        " JOIN scans s ON s.id = a.scan_id"
    )
    assert left["target_id"] != UUID(place["targetId"])
