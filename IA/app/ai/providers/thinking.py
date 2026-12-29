"""Turns the thinking of a model on or off, only where the model really does it.

LiteLLM lowers or drops what a model does not support, sometimes without a word: Gemini 3
gets "minimal" when "none" is asked. So what it would send is read before it is trusted.
"""

from collections.abc import Mapping
from typing import Any

from app.ai.enums import ProviderType, ThinkingMode
from app.ai.providers import client
from app.ai.tables import AiModel

_UNKNOWN = "its thinking cannot be set: the model is not in LiteLLM's catalog"


async def thinking_problem(
    model: AiModel, mode: ThinkingMode, *, max_output_tokens: int | None, temperature: float | None
) -> str | None:
    """Why this model cannot follow the mode, or None when it does."""
    if mode is ThinkingMode.DEFAULT:
        return None
    if not model.capabilities.get("reasoning"):
        return "it is not registered as a reasoning model"
    provider, identifier = model.provider.provider_type, model.model_identifier
    sent = await client.translate(provider, identifier, reasoning_effort=client.EFFORT[mode])
    if sent is None:
        return f"it does not accept thinking {mode.lower()}"
    catalog = await client.known_model(provider, identifier)
    if catalog is None:
        # A server of our own, such as Ollama: it answers 400 when it cannot, and the
        # answers are checked. The provider itself would need a catalog entry.
        local = provider in {ProviderType.OPENAI, ProviderType.OLLAMA} and model.provider.base_url
        return None if local else _UNKNOWN
    if mode is ThinkingMode.DISABLED:
        return None if _is_off(provider, catalog, sent) else "its thinking cannot be turned off"
    return _enabled_problem(provider, sent, max_output_tokens, temperature)


def _is_off(provider: ProviderType, catalog: Mapping[str, Any], sent: Mapping[str, Any]) -> bool:
    supported = catalog.get("supports_none_reasoning_effort")
    if supported is False:
        return False
    if provider is ProviderType.GEMINI:
        return sent.get("thinkingConfig", {}).get("thinkingBudget") == 0
    if provider is ProviderType.ANTHROPIC:
        # Nothing is sent to the models that only think when they are asked to.
        return sent.get("thinking", {}).get("type", "disabled") == "disabled"
    return supported is True


def _enabled_problem(
    provider: ProviderType,
    sent: Mapping[str, Any],
    max_output_tokens: int | None,
    temperature: float | None,
) -> str | None:
    if provider is not ProviderType.ANTHROPIC:
        return None
    if temperature not in (None, 1):
        return "it only accepts a temperature of 1 while it thinks"
    budget = sent.get("thinking", {}).get("budget_tokens", 0)
    if max_output_tokens and budget >= max_output_tokens:
        return f"it needs more than {budget} output tokens to think"
    return None
