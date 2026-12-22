"""The only test that calls a real provider. See "Live test" in the README.

Runs on the disposable database, with made-up data and a budget of 5 cents. The
policy under test enforces that budget before each call.
"""

import os
from decimal import Decimal
from typing import Literal

import pytest
from pydantic import BaseModel

from app.ai.enums import ProfileName
from app.ai.schemas.llm import Message
from app.ai.service import Origin
from tests.integration.ai.conftest import created

BUDGET_USD = 0.05
PROMPT = (
    "Made-up scan result for https://shop.example: the parameter `id` of /item answers"
    " with a database syntax error when it holds a single quote."
    " Contact: jane.doe@shop.example, password=synthetic-hunter2."
)


class _Key(str):
    """Pytest prints the arguments of a failing function: not this one."""

    __slots__ = ()

    def __repr__(self) -> str:
        return "<API key>"


TYPE = os.environ.get("LIVE_LLM_PROVIDER", "")
MODEL = os.environ.get("LIVE_LLM_MODEL", "")
KEY = _Key(os.environ.get("LIVE_LLM_API_KEY", ""))

pytestmark = pytest.mark.skipif(
    not (TYPE and MODEL and KEY), reason="needs LIVE_LLM_PROVIDER, _MODEL and _API_KEY"
)


class Finding(BaseModel):
    category: Literal["sql_injection", "xss", "other"]
    summary: str


async def test_a_real_provider(call, db, service, caplog):
    caplog.set_level("DEBUG")
    limits = {
        "dailyBudgetUsd": BUDGET_USD,
        "monthlyBudgetUsd": BUDGET_USD,
        "maxTokensPerRequest": 4_000,
        "maxRequestsPerMinute": 5,
        "maxConcurrentRequests": 1,
        "fallbackEnabled": False,
    }
    await created(call("PATCH", "policy", limits))

    # One provider, one model, one profile: nothing more is needed to start.
    provider = {"id": "00000000-0000-4000-8000-000000000001", "name": "Live", "providerType": TYPE}
    await created(call("POST", "providers", provider | {"apiKey": KEY}))
    model = await created(
        call(
            "POST",
            "models",
            {
                "id": "00000000-0000-4000-8000-000000000002",
                "providerId": provider["id"],
                "modelIdentifier": MODEL,
                "displayName": MODEL,
            },
        )
    )
    profile = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 1_000}
    await created(call("PUT", "profiles/FAST", profile | {"maxRetries": 0}))

    test = await created(call("POST", f"providers/{provider['id']}/test", {"modelId": model["id"]}))
    assert test["connected"] is True, test

    messages = [
        Message(role="system", content="Classify the finding and sum it up in one sentence."),
        Message(role="user", content=PROMPT),
    ]
    text = await service.complete(ProfileName.FAST, messages, Origin())
    assert text.output.strip()
    finding = await service.complete_structured(ProfileName.FAST, messages, Finding, Origin())
    assert finding.output.category == "sql_injection"
    for result in (text, finding):
        assert result.usage is not None
        assert result.usage.output_tokens > 0

    rows = await db.fetch("SELECT status, estimated_cost_usd FROM ai_usage_logs")
    spent = sum((row["estimated_cost_usd"] for row in rows), Decimal(0))
    assert [row["status"] for row in rows] == ["SUCCEEDED"] * 3
    assert 0 < spent <= BUDGET_USD
    for secret in (KEY, "shop.example", "synthetic-hunter2", finding.output.summary):
        assert secret not in caplog.text
    print(f"\n{TYPE} {MODEL}: 3 calls, {spent} USD")
