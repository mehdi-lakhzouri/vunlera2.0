"""The server that an attack asks the application to call. ZAP is a stub: see attack_stub.py."""

import pytest
from pydantic import SecretStr

from app.core.credentials import CredentialCipher
from app.integrations.zap import callbacks
from app.integrations.zap.enums import ZapCallbackService
from app.modules.scans import attack
from tests.integration.scans.conftest import ACTIVE_RULE, LAB_SCOPE, untouched
from tests.support.scan_stub import APP, alert
from tests.support.zap_stub import policy_rule

LOG4SHELL, SSRF = 40043, 40046
SERVER, TOKEN = "https://oast.example.com", "a-token-of-the-server"
PRIVATE = {"service": "PRIVATE", "address": "zap.lab", "port": 9095}
PUBLIC = {"service": "PUBLIC", "server": SERVER}


@pytest.fixture(autouse=True)
def waited(monkeypatch) -> list[float]:
    """Nobody waits for a late call, but the test knows how long a scan would have."""
    asked: list[float] = []

    class Seconds(dict):
        def __getitem__(self, service):
            asked.append(super().__getitem__(service))
            return 0.02

    monkeypatch.setattr(callbacks, "WAIT_SECONDS", Seconds(callbacks.WAIT_SECONDS))
    return asked


@pytest.fixture
def choose(db, settings):
    async def write(service="PRIVATE", address=None, port=None, server=None, token=None):
        cipher = CredentialCipher(settings.credential_encryption_key)
        await db.execute(
            "UPDATE zap_settings SET callback_service = $1, callback_address = $2,"
            " callback_port = $3, callback_server = $4, callback_token_ciphertext = $5",
            service,
            address,
            port,
            server,
            token and cipher.encrypt(SecretStr(token)),
        )

    return write


def sent_to_zap(lab, name: str) -> list[dict[str, str]]:
    return [params for call, params in lab.calls if call == f"oast/{name}"]


async def attacked(run_scan, policy) -> dict:
    return await run_scan(type="ACTIVE", policyId=await policy())


@pytest.mark.parametrize("chosen", [{}, {"service": "OFF", "address": "zap.lab", "port": 9095}])
async def test_without_a_ready_service_zap_only_loses_its_own_for_a_while(
    run_scan, lab, policy, choose, waited, chosen
):
    await choose(**chosen)
    scan = await attacked(run_scan, policy)
    assert (scan["status"], scan["summary"]["callbacks"]) == ("COMPLETED", None)
    assert lab.attacks[0]["options"]["callbacks"] == ""
    assert not sent_to_zap(lab, "setCallbackOptions")
    assert not sent_to_zap(lab, "setInteractshOptions")
    assert waited == []
    assert untouched(lab)


async def test_the_application_calls_zap_back(run_scan, lab, policy, choose, waited):
    await choose(**PRIVATE)
    lab.asked_calls, lab.received_calls = 5, 2
    lab.attack_alerts = [alert(ACTIVE_RULE, f"{APP}/about?id=1", risk="High", param="id")]
    scan = await attacked(run_scan, policy)
    assert scan["status"] == "COMPLETED"
    # What ZAP had counted before does not belong to this scan.
    assert scan["summary"]["callbacks"] == {"service": "PRIVATE", "sent": 5, "received": 2}
    (told,) = sent_to_zap(lab, "setCallbackOptions")
    assert told == {"localAddress": "0.0.0.0", "remoteAddress": "zap.lab", "port": "9095"}
    # The rules that want an outside server never get this one: they would look complete.
    assert lab.attacks[0]["options"]["callbacks"] == ""
    assert waited == [10]
    assert untouched(lab)


async def test_the_server_of_zap_does_not_restart_for_nothing(run_scan, lab, policy, choose):
    await choose(**PRIVATE)
    lab.callback_options |= {"remoteAddress": "zap.lab", "port": "9095"}
    assert (await attacked(run_scan, policy))["status"] == "COMPLETED"
    assert not sent_to_zap(lab, "setCallbackOptions")


@pytest.mark.parametrize("token", [None, TOKEN])
async def test_a_public_server_is_only_used_during_the_scan(
    run_scan, lab, policy, choose, waited, caplog, token
):
    caplog.set_level("DEBUG")
    await choose(**PUBLIC, token=token)
    lab.asked_calls = 4
    scan = await attacked(run_scan, policy)
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["callbacks"] == {"service": "PUBLIC", "sent": 4, "received": 0}
    assert lab.attacks[0]["options"]["callbacks"] == "Interactsh"
    # ZAP refuses an empty token, and takes the new rhythm at the second call.
    told = {"server": SERVER, "pollInSecs": "10", "authToken": token or "none"}
    assert lab.interactsh_options == [told, told]
    assert waited == [30]
    assert TOKEN not in caplog.text
    assert untouched(lab)


async def test_nobody_waits_when_nothing_was_asked(run_scan, lab, policy, choose, waited):
    await choose(**PRIVATE)
    scan = await attacked(run_scan, policy)
    assert scan["summary"]["callbacks"] == {"service": "PRIVATE", "sent": 0, "received": 0}
    assert waited == []


async def test_a_zap_that_counts_nothing_says_so(run_scan, lab, policy, choose, waited):
    await choose(**PRIVATE)
    lab.statistics = None
    scan = await attacked(run_scan, policy)
    assert scan["status"] == "COMPLETED"
    assert scan["summary"]["callbacks"] == {"service": "PRIVATE", "sent": None, "received": None}
    # It may have asked.
    assert waited == [10]


async def test_a_token_that_cannot_be_read_ends_the_scan_before_the_attack(
    run_scan, lab, policy, choose, db
):
    await choose(**PUBLIC)
    await db.execute("UPDATE zap_settings SET callback_token_ciphertext = 'of another key'")
    scan = await attacked(run_scan, policy)
    assert (scan["status"], scan["error"]) == ("FAILED", "ZAP_ERROR")
    assert lab.attacks == []
    assert untouched(lab)


async def test_a_cancelled_scan_does_not_wait_for_late_calls(
    run_scan, lab, policy, choose, monkeypatch, db
):
    monkeypatch.setattr(callbacks, "WAIT_SECONDS", dict.fromkeys(ZapCallbackService, 60))
    await choose(**PRIVATE)
    lab.asked_calls = 1
    waits = attack._wait_for_callbacks

    async def cancelled(run, read):
        await db.execute("UPDATE scans SET status = 'CANCEL_REQUESTED'")
        await waits(run, read)

    monkeypatch.setattr(attack, "_wait_for_callbacks", cancelled)
    scan = await attacked(run_scan, policy)
    assert scan["status"] == "CANCELLED"
    assert untouched(lab)


async def test_the_preview_says_what_becomes_of_the_rules(data, policy, choose):
    rules = [policy_rule(rule, alertThreshold="MEDIUM") for rule in (LOG4SHELL, SSRF)]
    body = {"type": "ACTIVE", "policyId": await policy(*rules), "scope": LAB_SCOPE}

    async def told() -> list[str]:
        return [n["message"] for n in (await data("POST", "/preview", body))["notices"]]

    skipped = "Log4Shell cannot run: ZAP needs a public callback service for that."
    blind = "Server-side request forgery may find nothing: no callback service is ready."
    assert [text for text in await told() if "callback" in text] == [skipped, blind]
    await choose(**PRIVATE)
    assert [text for text in await told() if "callback" in text] == [skipped]
    await choose(**PUBLIC)
    (told_once,) = [text for text in await told() if "public" in text]
    assert "which sees these calls" in told_once
