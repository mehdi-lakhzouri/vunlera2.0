"""What goes into an LLM call and what comes out."""

from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, Protocol
from uuid import UUID

from pydantic import Field, SecretStr

from app.ai.enums import ProviderType, ThinkingMode
from app.core.responses import ApiModel


class Capabilities(ApiModel):
    structured_outputs: bool = False
    tool_calling: bool = False
    vision: bool = False
    reasoning: bool = False


class Message(ApiModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1)


class Composer(Protocol):
    """Writes the messages once it is known which model reads them.

    It masks the sensitive data itself, whatever the policy says.
    """

    async def compose(self, room: int, count: Callable[[str], Awaitable[int]]) -> Sequence[Message]:
        """`room`: the tokens left for all the messages, which `count` estimates."""
        ...


@dataclass(frozen=True, slots=True)
class ModelTarget:
    """One model with what it takes to reach it. `repr` never shows the key."""

    provider_type: ProviderType
    model_identifier: str
    api_key: SecretStr
    base_url: str | None
    timeout_seconds: float
    max_output_tokens: int | None = None
    temperature: float | None = None
    thinking_mode: ThinkingMode = ThinkingMode.DEFAULT


@dataclass(frozen=True, slots=True)
class TokenUsage:
    input_tokens: int
    output_tokens: int


@dataclass(frozen=True, slots=True)
class RunLimits:
    """Of one agent run, on top of the profile and the policy: the lowest limit wins."""

    run_id: UUID
    # Requests sent to a provider, with the retries and the fallback.
    max_calls: int
    max_output_tokens: int


@dataclass(frozen=True, slots=True)
class RunUsage:
    """What one agent run has used."""

    calls: int
    tokens: int


@dataclass(frozen=True, slots=True)
class ProviderReply[T]:
    """`usage` is None when the provider does not report it. `thought` tells that the model
    thought before it answered; what it thought is never kept."""

    output: T
    usage: TokenUsage | None
    truncated: bool = False
    thought: bool = False


@dataclass(frozen=True, slots=True)
class LlmResult[T]:
    output: T
    model_id: UUID
    usage: TokenUsage | None
    cost_usd: Decimal
    fallback_used: bool
