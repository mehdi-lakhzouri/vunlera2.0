"""Against the catalog and the translation of the installed LiteLLM: nothing is sent."""

import pytest

from app.ai.enums import ProviderType, ThinkingMode
from app.ai.providers.thinking import thinking_problem
from app.ai.tables import AiModel, AiProvider

DEFAULT, ENABLED, DISABLED = ThinkingMode
OLLAMA = "http://127.0.0.1:11434/v1"
CANNOT = "its thinking cannot be turned off"


def model(
    provider: str, identifier: str, base_url: str | None = None, *, reasoning: bool = True
) -> AiModel:
    return AiModel(
        model_identifier=identifier,
        capabilities={"reasoning": reasoning},
        provider=AiProvider(provider_type=ProviderType(provider), base_url=base_url),
    )


async def problem(
    model: AiModel, mode: ThinkingMode, tokens: int = 4_000, temperature: float | None = None
) -> str | None:
    return await thinking_problem(model, mode, max_output_tokens=tokens, temperature=temperature)


@pytest.mark.parametrize(
    ("provider", "identifier", "off"),
    [
        ("GEMINI", "gemini-2.5-flash", None),
        ("GEMINI", "gemini-2.5-pro", CANNOT),
        # LiteLLM would send "minimal" or "low" without a word.
        ("GEMINI", "gemini-3.5-flash-lite", CANNOT),
        ("GEMINI", "gemini-3-pro-preview", CANNOT),
        ("OPENAI", "gpt-5.1", None),
        ("OPENAI", "gpt-5-mini", "it does not accept thinking disabled"),
        # LiteLLM would send "none", which the catalog does not confirm.
        ("OPENAI", "o3-mini", CANNOT),
        ("ANTHROPIC", "claude-haiku-4-5", None),
        ("ANTHROPIC", "claude-sonnet-5", None),
        ("ANTHROPIC", "claude-sonnet-5-5", CANNOT),
        ("ANTHROPIC", "claude-opus-5-6", "it does not accept thinking disabled"),
        ("XAI", "grok-4.3", CANNOT),
    ],
)
async def test_each_model_is_asked_only_what_it_does(provider, identifier, off):
    reasoning = model(provider, identifier)
    assert await problem(reasoning, DEFAULT) is None
    assert await problem(reasoning, ENABLED) is None
    assert await problem(reasoning, DISABLED) == off


@pytest.mark.parametrize("mode", [ENABLED, DISABLED])
async def test_a_model_that_does_not_reason_has_nothing_to_set(mode):
    assert await problem(model("OPENAI", "gpt-4.1", reasoning=False), mode)
    # Declared by mistake: the provider would refuse it.
    assert await problem(model("OPENAI", "gpt-4.1"), mode)
    assert await problem(model("OPENAI", "gpt-4.1", reasoning=False), DEFAULT) is None


@pytest.mark.parametrize("mode", [ENABLED, DISABLED])
async def test_an_unknown_model_needs_a_server_of_our_own(mode):
    assert await problem(model("OPENAI", "qwen3.5:4b", OLLAMA), mode) is None
    assert await problem(model("OPENAI", "qwen3.5:4b", OLLAMA, reasoning=False), mode)
    assert "catalog" in (await problem(model("OPENAI", "gpt-unheard-of"), mode) or "")


async def test_claude_needs_room_and_its_own_temperature_to_think():
    claude = model("ANTHROPIC", "claude-haiku-4-5")
    assert "output tokens" in (await problem(claude, ENABLED, tokens=1_000) or "")
    assert "temperature" in (await problem(claude, ENABLED, temperature=0.2) or "")
    assert await problem(claude, ENABLED, temperature=1) is None
    assert await problem(claude, DISABLED, tokens=100, temperature=0.2) is None
