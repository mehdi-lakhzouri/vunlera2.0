"""The real model of the live tests, read from the environment. See "Live tests" in the README."""

import os
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import uuid4

import httpx
import pytest

BUDGET_USD = 0.05


class _Key(str):
    """Pytest prints the arguments of a failing function: not this one."""

    __slots__ = ()

    def __repr__(self) -> str:
        return "<API key>"


TYPE = os.environ.get("LIVE_LLM_PROVIDER", "")
MODEL = os.environ.get("LIVE_LLM_MODEL", "")
KEY = _Key(os.environ.get("LIVE_LLM_API_KEY", ""))
# A server of our own, such as Ollama. LiteLLM does not know its models.
BASE_URL = os.environ.get("LIVE_LLM_BASE_URL") or None
THINKING = os.environ.get("LIVE_LLM_THINKING", "DEFAULT")

_LOCAL_MODEL = {
    "contextWindow": 4_096,
    "maxOutputTokens": 2_048,
    "inputCostPerMillion": 0,
    "outputCostPerMillion": 0,
    "capabilities": {"structuredOutputs": True, "reasoning": True},
}

needs_a_model = pytest.mark.skipif(
    not (TYPE and MODEL and KEY), reason="needs LIVE_LLM_PROVIDER, _MODEL and _API_KEY"
)


async def configure(call: Callable[..., Awaitable[httpx.Response]]) -> dict[str, Any]:
    """One provider, one model, the FAST profile: nothing more is needed to start."""

    async def created(method: str, path: str, body: dict[str, Any]) -> dict[str, Any]:
        response = await call(method, path, body)
        assert response.status_code in {200, 201}, response.text
        return response.json()["data"]

    limits = {
        "dailyBudgetUsd": BUDGET_USD,
        "monthlyBudgetUsd": BUDGET_USD,
        "maxTokensPerRequest": 4_000,
        "maxRequestsPerMinute": 30,
        "maxConcurrentRequests": 1,
        "fallbackEnabled": False,
    }
    await created("PATCH", "policy", limits)
    provider = {
        "id": str(uuid4()),
        "name": "Live",
        "providerType": TYPE,
        "apiKey": KEY,
        "baseUrl": BASE_URL,
    }
    await created("POST", "providers", provider)
    model = {
        "id": str(uuid4()),
        "providerId": provider["id"],
        "modelIdentifier": MODEL,
        "displayName": MODEL,
        **(_LOCAL_MODEL if BASE_URL else {}),
    }
    await created("POST", "models", model)
    profile = {
        "version": 0,
        "primaryModelId": model["id"],
        "maxOutputTokens": 1_000,
        "maxRetries": 0,
        "thinkingMode": THINKING,
    }
    await created("PUT", "profiles/FAST", profile)
    return model
