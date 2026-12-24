import json

import pytest

from app.modules.auth_profiles.scripts import ScriptError, check_script
from tests.support.login_app import PASSWORD, USERNAME
from tests.support.sign_in_stub import APP, statement, zest

SECRETS = (USERNAME, PASSWORD)
LAUNCH, *STEPS = zest()["statements"]
TYPE = STEPS[0]


def check(script) -> None:
    check_script(json.dumps(script), [APP], SECRETS)


def test_accepts_what_zap_writes():
    check(zest())
    check(zest(LAUNCH, *STEPS, statement("ZestActionSleep", milliseconds=1000)))


@pytest.mark.parametrize(
    "script",
    [
        zest(*STEPS),
        zest(LAUNCH, LAUNCH, *STEPS),
        zest(LAUNCH, STEPS[2]),
        zest(LAUNCH | {"url": "http://elsewhere.test/login"}, *STEPS),
        zest(LAUNCH | {"url": "file:///etc/passwd"}, *STEPS),
        zest(LAUNCH | {"profilePath": "/home/zap/profile"}, *STEPS),
        zest(LAUNCH | {"headless": False}, *STEPS),
        zest(LAUNCH | {"capabilities": "proxy=evil"}, *STEPS),
        zest(LAUNCH, *STEPS, TYPE | {"value": PASSWORD}),
        zest(LAUNCH, *STEPS, statement("ZestActionInvoke", script="evil")),
        zest(LAUNCH, *STEPS, statement("ZestRequest", url="http://elsewhere.test", method="GET")),
        zest(LAUNCH, *STEPS, statement("ZestClientScreenshot", filePath="/tmp/x")),
        zest(LAUNCH, *STEPS, statement("ZestActionSleep", milliseconds=10_000_000)),
        zest(authentication=[{"elementType": "ZestHttpAuthentication"}]),
        zest(options={"failOnError": "false"}),
        zest(type="Passive"),
        zest(extra="field"),
    ],
)
def test_refuses_anything_else(script):
    with pytest.raises(ScriptError) as refused:
        check(script)
    assert PASSWORD not in str(refused.value)


@pytest.mark.parametrize("content", ["", "[]", "print('x')", json.dumps(zest(about="x" * 70_000))])
def test_refuses_what_is_not_a_script(content):
    with pytest.raises(ScriptError):
        check_script(content, [APP], SECRETS)
