"""The real sequence, with a real ZAP and the application of tests/support/login_app.py.

See "Authentication lab" in the README. Runs only with AUTH_LAB_ZAP_URL, AUTH_LAB_ZAP_KEY
and AUTH_LAB_CA_FILE.
"""

import json
import os
from typing import Any

import pytest
from pydantic import SecretStr

from app.core.config import Settings, load_settings
from app.core.credentials import CredentialCipher
from app.integrations.zap.connection import check
from tests.integration.auth_profiles.conftest import profile_body
from tests.support.login_app import PASSWORD, SESSION, USERNAME
from tests.support.sign_in_stub import APP

URL = os.environ.get("AUTH_LAB_ZAP_URL", "")
KEY = os.environ.get("AUTH_LAB_ZAP_KEY", "")
CA = os.environ.get("AUTH_LAB_CA_FILE", "")

pytestmark = pytest.mark.skipif(not (URL and KEY and CA), reason="needs the authentication lab")

LOGOUT = f"{APP}/logout"
WRONG = {"username": USERNAME, "password": "not-the-password", "dedicatedAccount": True}


@pytest.fixture
def settings() -> Settings:
    return load_settings(
        zap_allowed_origins=URL,
        zap_ca_file=CA,
        zap_egress_restricted=True,
        auth_test_allowed_origins=APP,
        zap_script_transfer_enabled=True,
    )


@pytest.fixture(autouse=True)
async def _real_zap(db: Any, settings: Settings) -> None:
    found = await check(URL, SecretStr(KEY), 10, settings.zap_ca_file)
    assert found.add_ons, found.message
    await db.execute(
        "UPDATE zap_settings SET base_url = $1, credential_ciphertext = $2, version = $3,"
        " add_ons = $4",
        URL,
        CredentialCipher(settings.credential_encryption_key).encrypt(SecretStr(KEY)),
        found.version,
        json.dumps([add_on.model_dump() for add_on in found.add_ons]),
    )


def _body(method: str, proof: str = "/account", **configuration: Any) -> dict[str, Any]:
    body = profile_body(method)
    body["configuration"] |= configuration
    body["verification"] |= {"proofUrl": f"{APP}{proof}"}
    if proof == "/account" and method != "MANUAL":
        body["verification"]["logoutUrl"] = LOGOUT
    return body


CASES = {
    "browser": _body("BROWSER"),
    "single page": _body("BROWSER", "/api/me", loginUrl=f"{APP}/spa"),
    "basic": _body("HTTP", "/basic"),
    "digest": _body("HTTP", "/digest"),
    "form": _body("FORM"),
    "json": _body("JSON", "/api/me", loginUrl=f"{APP}/api/login", tokenPath="token"),
}


@pytest.mark.parametrize("name", CASES)
async def test_tells_a_good_password_from_a_wrong_one(name, data, test_profile):
    profile = await data("POST", "", CASES[name])
    # The wrong one comes last: what the first sign-in left in ZAP must not help it.
    good = await test_profile(profile["id"])
    assert (good["status"], good["verdict"], good["reason"]) == ("SUCCEEDED", "VERIFIED", None)
    await data("PUT", f"/{profile['id']}/credentials", WRONG)
    bad = await test_profile(profile["id"])
    assert (bad["verdict"], bad["reason"]) == ("FAILED", "LOGIN_FAILED")
    assert good["observations"]["zapCleaned"]
    assert bad["observations"]["zapCleaned"]


async def test_never_trusts_the_session_of_an_earlier_test(data, test_profile):
    body = _body("BROWSER")
    del body["verification"]["logoutUrl"]
    profile = await data("POST", "", body)
    assert (await test_profile(profile["id"]))["verdict"] == "VERIFIED"
    await data("PUT", f"/{profile['id']}/credentials", WRONG)
    result = await test_profile(profile["id"])
    assert (result["verdict"], result["reason"]) == ("INCONCLUSIVE", "PREVIOUS_SESSION_ACTIVE")


async def test_uses_a_pasted_session(data, test_profile):
    cookies = {"cookies": [{"name": "sid", "value": SESSION}], "dedicatedAccount": True}
    profile = await data("POST", "", _body("MANUAL") | {"credentials": cookies})
    assert (await test_profile(profile["id"]))["verdict"] == "VERIFIED"
    wrong = {"cookies": [{"name": "sid", "value": "expired"}], "dedicatedAccount": True}
    await data("PUT", f"/{profile['id']}/credentials", wrong)
    assert (await test_profile(profile["id"]))["reason"] == "LOGIN_FAILED"


async def test_refuses_a_public_proof_and_a_sign_in_elsewhere(data, test_profile):
    public = await data("POST", "", _body("BROWSER", "/public"))
    assert (await test_profile(public["id"]))["reason"] == "PROOF_IS_PUBLIC"
    away = _body("BROWSER", loginUrl=f"{APP}/away") | {"name": "Away"}
    result = await test_profile((await data("POST", "", away))["id"])
    assert (result["verdict"], result["reason"]) == ("FAILED", "OUT_OF_SCOPE")
    assert result["observations"]["outOfScopeOrigins"] == ["http://outside.lab:8000"]


async def test_the_ai_writes_a_script_that_works_without_it(data, test_profile):
    body = _body("AI_ASSISTED", loginUrl=f"{APP}/two-steps", hint="The password comes second.")
    profile = await data("POST", "", body)
    first = await test_profile(profile["id"])
    assert (first["verdict"], first["reason"]) == ("VERIFIED", None)
    assert first["observations"]["usedAi"]

    script = await data("GET", f"/{profile['id']}/script")
    assert script["status"] == "PENDING_APPROVAL"
    assert PASSWORD not in script["content"]
    await data("POST", f"/{profile['id']}/script/approve", {"hash": script["hash"]})
    second = await test_profile(profile["id"])
    assert second["verdict"] == "VERIFIED"
    assert not second["observations"]["usedAi"]
