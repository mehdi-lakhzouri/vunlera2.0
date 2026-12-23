"""Reads the version and the add-ons of a real ZAP, and changes nothing.

Runs only with ZAP_LIVE_URL and ZAP_LIVE_API_KEY.
"""

import os

import pytest
from pydantic import SecretStr

from app.integrations.zap.connection import check
from app.integrations.zap.enums import ZapCheckStatus

URL = os.environ.get("ZAP_LIVE_URL", "")
KEY = os.environ.get("ZAP_LIVE_API_KEY", "")

pytestmark = pytest.mark.skipif(not (URL and KEY), reason="needs a real ZAP")


async def test_connects():
    result = await check(URL, SecretStr(KEY), 10)
    print(
        f"\n{result.status}, ZAP {result.version}, {result.latency_ms} ms,"
        f" {len(result.add_ons or [])} add-ons, key required: {result.api_key_required}"
    )
    assert result.status in {ZapCheckStatus.CONNECTED, ZapCheckStatus.DEGRADED}, result.message
    assert result.version
    assert result.add_ons


async def test_tells_a_wrong_key_from_an_outage():
    result = await check(URL, SecretStr("not-the-key"), 10)
    assert result.status is ZapCheckStatus.AUTHENTICATION_FAILED
