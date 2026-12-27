"""Three calls to a real model. See "Live tests" in the README.

Runs on the disposable database, with made-up data and a budget of 5 cents. The
policy under test enforces that budget before each call.
"""

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.ai.enums import ProfileName
from app.ai.schemas.llm import Message
from app.ai.service import Origin
from tests.integration.ai.conftest import created
from tests.support import live_llm

PROMPT = (
    "Made-up scan result for https://shop.example: the parameter `id` of /item answers"
    " with a database syntax error when it holds a single quote."
    " Contact: jane.doe@shop.example, password=synthetic-hunter2."
)

pytestmark = live_llm.needs_a_model


class Finding(BaseModel):
    category: Literal["sql_injection", "xss", "other"]
    summary: str


async def test_a_real_provider(call, db, service, caplog):
    caplog.set_level("DEBUG")
    model = await live_llm.configure(call)
    path = f"providers/{model['providerId']}/test"
    test = await created(call("POST", path, {"modelId": model["id"]}))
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
    assert spent <= live_llm.BUDGET_USD
    assert spent > 0 or live_llm.BASE_URL
    for secret in (live_llm.KEY, "shop.example", "synthetic-hunter2", finding.output.summary):
        assert secret not in caplog.text
    print(f"\n{live_llm.TYPE} {live_llm.MODEL}: 3 calls, {spent} USD")
