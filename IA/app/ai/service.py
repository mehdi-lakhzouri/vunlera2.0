"""The single way to call a language model.

A feature names a profile, such as FAST. This service picks the model, hides
sensitive data, enforces the policy, retries, falls back and logs every attempt.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.ai.enums import ModelType, ProfileName, ProviderType, ThinkingMode, UsageStatus
from app.ai.errors import FALLBACK, RETRYABLE, LlmError, LlmErrorCode
from app.ai.guardrails.limits import read_policy, reserve, run_usage, settle
from app.ai.providers import client
from app.ai.providers.thinking import thinking_problem
from app.ai.schemas.llm import (
    Capabilities,
    Composer,
    LlmResult,
    Message,
    ModelTarget,
    ProviderReply,
    RunLimits,
    RunUsage,
    TokenUsage,
)
from app.ai.tables import AiModel, AiModelProfile, AiPolicy
from app.core.context import get_context, new_context
from app.core.credentials import CredentialCipher, CredentialError
from app.core.database import Database
from app.core.logging import get_logger
from app.core.redaction import redact_content

logger = get_logger(__name__)

MAX_BACKOFF_SECONDS = 8
TEST_TIMEOUT_SECONDS = 15
# Enough for a reasoning model to say something.
TEST_OUTPUT_TOKENS = 256
# The marks that a provider writes around the messages.
FRAME_TOKENS = 32

# The provider may have done the work: the highest cost stays on the books.
_MAY_BE_BILLED = frozenset(
    {
        LlmErrorCode.TIMEOUT,
        LlmErrorCode.CANCELLED,
        LlmErrorCode.CONTENT_FILTERED,
        LlmErrorCode.UNKNOWN,
    }
)


@dataclass(frozen=True, slots=True)
class Origin:
    """For whom the call is made. Written to the usage log."""

    project_id: UUID | None = None
    user_id: UUID | None = None
    # The operation of an agent run that makes it.
    span_id: UUID | None = None


@dataclass(frozen=True, slots=True)
class _Exchange[R, T]:
    """`text` is what gets counted; `read` turns the reply into the result, or refuses it."""

    text: str
    send: Callable[[ModelTarget], Awaitable[ProviderReply[R]]]
    read: Callable[[ProviderReply[R]], T]
    # The longest part, when the model reads each one by itself.
    longest: str | None = None


@dataclass(frozen=True, slots=True)
class _Plan:
    profile: AiModelProfile
    policy: AiPolicy
    models: list[AiModel]
    run: RunLimits | None

    def clean(self, text: str) -> str:
        return redact_content(text) if self.policy.sensitive_data_redaction else text


def cost_usd(model: AiModel, usage: TokenUsage) -> Decimal:
    """From our own prices. Discounts for cached tokens are ignored."""
    return (
        usage.input_tokens * model.input_cost_per_million
        + usage.output_tokens * model.output_cost_per_million
    ) / 1_000_000


def _read_text(reply: ProviderReply[str]) -> str:
    if reply.truncated:
        raise LlmError(LlmErrorCode.OUTPUT_TRUNCATED, "The answer reached the output limit.")
    if not reply.output.strip():
        raise LlmError(LlmErrorCode.INVALID_OUTPUT, "The model answered nothing.")
    return reply.output


class LlmService:
    def __init__(self, database: Database, cipher: CredentialCipher) -> None:
        self._database = database
        self._cipher = cipher

    async def complete(
        self, profile: ProfileName, messages: Sequence[Message], origin: Origin
    ) -> LlmResult[str]:
        plan = await self._plan(profile, ModelType.CHAT)
        return await self._run(plan, _text_exchange(plan, messages, None, _read_text), origin)

    async def complete_structured[T: BaseModel](
        self,
        profile: ProfileName,
        messages: Sequence[Message] | Composer,
        schema: type[T],
        origin: Origin,
        run: RunLimits | None = None,
        *,
        local_only: bool = False,
    ) -> LlmResult[T]:
        """`messages` may be a composer, which writes them for each model that is tried.

        `local_only`: no provider outside may read them, not even as a fallback.
        """

        def read(reply: ProviderReply[str]) -> T:
            try:
                return schema.model_validate_json(_read_text(reply))
            except ValidationError:
                raise LlmError(
                    LlmErrorCode.INVALID_OUTPUT, "The answer does not match the expected format."
                ) from None

        plan = await self._plan(
            profile, ModelType.CHAT, structured=True, run=run, local_only=local_only
        )
        if isinstance(messages, Sequence):
            return await self._run(plan, _text_exchange(plan, messages, schema, read), origin)

        async def written_for(model: AiModel) -> _Exchange[str, T]:
            composed = await messages.compose(*await self._room(plan, model, schema))
            return _exchange(composed, schema, read)

        return await self._run(plan, written_for, origin)

    async def _room(
        self, plan: _Plan, model: AiModel, schema: type[BaseModel]
    ) -> tuple[int, Callable[[str], Awaitable[int]]]:
        """What the answer and its format leave to the messages, and how to count them."""
        target = self._target(model, plan.profile, plan.run)

        async def count(text: str) -> int:
            return await client.count_at_most(target, text)

        largest = min(model.context_window, plan.policy.max_tokens_per_request)
        taken = (target.max_output_tokens or 0) + FRAME_TOKENS + await count(_format(schema))
        return largest - taken, count

    async def embed(
        self, texts: Sequence[str], origin: Origin, *, local_only: bool = False
    ) -> LlmResult[list[list[float]]]:
        """`local_only`: no provider outside may read them."""
        plan = await self._plan(ProfileName.EMBEDDING, ModelType.EMBEDDING, local_only=local_only)
        exchange = _embedding_exchange([plan.clean(text) for text in texts])
        return await self._run(plan, exchange, origin)

    async def refusal(
        self, profile: ProfileName, *, local_only: bool = False
    ) -> LlmErrorCode | None:
        """Why a structured question would not be sent, as it is configured now. Sends nothing."""
        try:
            plan = await self._plan(
                profile, profile.model_type, structured=True, local_only=local_only
            )
        except LlmError as error:
            return error.code
        return None if plan.policy.enabled else LlmErrorCode.AI_DISABLED

    async def spent(self, run_id: UUID) -> RunUsage:
        async with self._database.sessions() as session:
            return await run_usage(session, run_id)

    async def test_model(self, model: AiModel, origin: Origin) -> int:
        """A tiny real call, under the same policy. Returns the latency in milliseconds."""
        started = time.monotonic()
        attempt = _attempt_fields(origin, number=1, fallback=False, profile_id=None)
        if model.model_type is ModelType.EMBEDDING:
            await self._attempt(
                self._target(model, None), model, _embedding_exchange(["test"]), attempt
            )
        else:
            messages = [Message(role="user", content="Reply with the word OK.")]
            local = model.provider.provider_type is ProviderType.OLLAMA
            exchange = _Exchange[str, str | None](
                messages[0].content,
                lambda target: client.complete(target, messages),
                # For local chat, a reasoning-only or empty response is not enough.
                _read_text if local else lambda _reply: None,
            )
            target = self._target(model, None)
            if local and model.capabilities.get("reasoning"):
                target = replace(target, thinking_mode=ThinkingMode.DISABLED)
            await self._attempt(target, model, exchange, attempt)
        return _elapsed_ms(started)

    async def _plan(
        self,
        name: ProfileName,
        model_type: ModelType,
        *,
        structured: bool = False,
        run: RunLimits | None = None,
        local_only: bool = False,
    ) -> _Plan:
        """Checks the configuration before anything is sent."""
        if name.model_type is not model_type:
            raise ValueError(f"The {name} profile cannot be used for this call")
        async with self._database.sessions() as session:
            policy = await read_policy(session)
            profile = (
                await session.scalars(
                    select(AiModelProfile)
                    .where(AiModelProfile.name == name, AiModelProfile.enabled)
                    .options(
                        joinedload(AiModelProfile.primary_model),
                        joinedload(AiModelProfile.fallback_model),
                    )
                )
            ).one_or_none()
        if profile is None:
            raise LlmError(LlmErrorCode.NOT_CONFIGURED, f"The {name} profile is not configured.")
        candidates = [profile.primary_model]
        if policy.fallback_enabled and profile.fallback_model:
            candidates.append(profile.fallback_model)
        models = [m for m in candidates if _is_approved(m, structured=structured)]
        if not models:
            raise LlmError(
                LlmErrorCode.NOT_CONFIGURED, f"No approved model can serve the {name} profile."
            )
        if local_only:
            models = [m for m in models if m.provider.provider_type is ProviderType.OLLAMA]
            if not models:
                raise LlmError(
                    LlmErrorCode.DATA_NOT_ALLOWED,
                    f"The {name} profile has no local model for confidential data.",
                )
        return _Plan(profile, policy, models, run)

    def _target(
        self, model: AiModel, profile: AiModelProfile | None, run: RunLimits | None = None
    ) -> ModelTarget:
        limit = profile.max_output_tokens if profile else TEST_OUTPUT_TOKENS
        if model.model_type is ModelType.EMBEDDING:
            limit = None
        elif limit and model.max_output_tokens:
            limit = min(limit, model.max_output_tokens)
        if limit and run:
            limit = min(limit, run.max_output_tokens)
        temperature = profile.temperature if profile else None
        try:
            api_key = self._cipher.decrypt(model.provider.credential_ciphertext)
        except CredentialError:
            raise LlmError(
                LlmErrorCode.NOT_CONFIGURED,
                "The stored API key cannot be decrypted: enter it again.",
            ) from None
        return ModelTarget(
            provider_type=model.provider.provider_type,
            model_identifier=model.model_identifier,
            api_key=api_key,
            base_url=model.provider.base_url,
            timeout_seconds=profile.timeout_seconds if profile else TEST_TIMEOUT_SECONDS,
            max_output_tokens=limit,
            temperature=None if temperature is None else float(temperature),
            thinking_mode=profile.thinking_mode if profile else ThinkingMode.DEFAULT,
        )

    async def _run[R, T](
        self,
        plan: _Plan,
        exchange: _Exchange[R, T] | Callable[[AiModel], Awaitable[_Exchange[R, T]]],
        origin: Origin,
    ) -> LlmResult[T]:
        """Each model gets 1 + max_retries attempts, then the next one takes over."""
        number = 0
        for position, model in enumerate(plan.models):
            fallback = model.id != plan.profile.primary_model_id
            sent = await exchange(model) if callable(exchange) else exchange
            for retry in range(plan.profile.max_retries + 1):
                number += 1
                attempt = _attempt_fields(origin, number, fallback, plan.profile.id)
                try:
                    target = self._target(model, plan.profile, plan.run)
                    await _check_thinking(model, target)
                    output, usage, cost = await self._attempt(
                        target, model, sent, attempt, plan.run
                    )
                except LlmError as error:
                    if error.code in RETRYABLE and retry < plan.profile.max_retries:
                        await asyncio.sleep(min(2**retry, MAX_BACKOFF_SECONDS))
                        continue
                    if error.code in FALLBACK and position + 1 < len(plan.models):
                        logger.warning(
                            "Falling back to another model",
                            event_type="llm.fallback",
                            profile=plan.profile.name.value,
                            error_code=error.code.value,
                        )
                        break
                    raise
                return LlmResult(output, model.id, usage, cost, fallback)
        raise AssertionError("the last attempt returns or raises")

    async def _attempt[R, T](
        self,
        target: ModelTarget,
        model: AiModel,
        exchange: _Exchange[R, T],
        attempt: dict[str, Any],
        run: RunLimits | None = None,
    ) -> tuple[T, TokenUsage | None, Decimal]:
        """One HTTP request: reserved before, settled after, whatever happens."""
        highest = TokenUsage(
            await client.count_tokens(target, exchange.text), target.max_output_tokens or 0
        )
        tokens = highest.input_tokens + highest.output_tokens
        # Not the estimate of the cost: a request that is cut loses its instructions.
        alone = exchange.text if exchange.longest is None else exchange.longest
        needed = await client.count_at_most(target, alone) + highest.output_tokens
        if needed + FRAME_TOKENS > model.context_window:
            raise LlmError(LlmErrorCode.CONTEXT_TOO_LONG, "The request is too long for the model.")
        cost = cost_usd(model, highest)
        async with self._database.sessions.begin() as session:
            usage_id = await reserve(
                session,
                tokens,
                cost,
                run,
                model_id=model.id,
                provider_id=model.provider_id,
                **attempt,
            )

        started = time.monotonic()
        usage: TokenUsage | None = None
        failure: LlmErrorCode | None = LlmErrorCode.CANCELLED
        try:
            reply = await exchange.send(target)
            usage = reply.usage
            if reply.thought and target.thinking_mode is ThinkingMode.DISABLED:
                raise LlmError(
                    LlmErrorCode.THINKING_NOT_DISABLED,
                    "The model thought although its profile turns thinking off.",
                )
            if not reply.thought and target.thinking_mode is ThinkingMode.ENABLED:
                # Not a failure: a model may find that a question needs no thinking.
                logger.warning(
                    "The model did not report any thinking", event_type="llm.no_thinking"
                )
            output = exchange.read(reply)
            failure = None
        except LlmError as error:
            failure = error.code
            raise
        finally:
            if usage:
                cost = cost_usd(model, usage)
            elif failure and failure not in _MAY_BE_BILLED:
                cost = Decimal(0)
            # Shielded: a cancelled request must not stay PENDING.
            await asyncio.shield(self._settle(usage_id, failure, usage, cost, _elapsed_ms(started)))
        return output, usage, cost

    async def _settle(
        self,
        usage_id: UUID,
        failure: LlmErrorCode | None,
        usage: TokenUsage | None,
        cost: Decimal,
        latency_ms: int,
    ) -> None:
        async with self._database.sessions.begin() as session:
            await settle(
                session,
                usage_id,
                UsageStatus.FAILED if failure else UsageStatus.SUCCEEDED,
                error_code=failure,
                input_tokens=usage.input_tokens if usage else 0,
                output_tokens=usage.output_tokens if usage else 0,
                estimated_cost_usd=cost,
                latency_ms=latency_ms,
            )


async def _check_thinking(model: AiModel, target: ModelTarget) -> None:
    """Again at each call: the model may have changed since the profile was saved."""
    problem = await thinking_problem(
        model,
        target.thinking_mode,
        max_output_tokens=target.max_output_tokens,
        temperature=target.temperature,
    )
    if problem:
        raise LlmError(LlmErrorCode.NOT_CONFIGURED, f"{model.display_name}: {problem}.")


def _is_approved(model: AiModel, *, structured: bool) -> bool:
    return (
        model.enabled
        and model.provider.enabled
        and (not structured or Capabilities.model_validate(model.capabilities).structured_outputs)
    )


def _text_exchange[T](
    plan: _Plan,
    messages: Sequence[Message],
    schema: type[BaseModel] | None,
    read: Callable[[ProviderReply[str]], T],
) -> _Exchange[str, T]:
    cleaned = [Message(role=m.role, content=plan.clean(m.content)) for m in messages]
    return _exchange(cleaned, schema, read)


def _exchange[T](
    messages: Sequence[Message],
    schema: type[BaseModel] | None,
    read: Callable[[ProviderReply[str]], T],
) -> _Exchange[str, T]:
    text = "\n".join(message.content for message in messages) + _format(schema)
    return _Exchange(text, lambda target: client.complete(target, messages, schema), read)


def _format(schema: type[BaseModel] | None) -> str:
    return str(schema.model_json_schema()) if schema else ""


def _embedding_exchange(texts: list[str]) -> _Exchange[list[list[float]], list[list[float]]]:
    return _Exchange(
        "\n".join(texts),
        lambda target: client.embed(target, texts),
        lambda reply: reply.output,
        longest=max(texts, key=len, default=""),
    )


def _attempt_fields(
    origin: Origin, number: int, fallback: bool, profile_id: UUID | None
) -> dict[str, Any]:
    context = get_context() or new_context()
    return {
        "request_id": UUID(context.request_id),
        "correlation_id": context.correlation_id,
        "attempt_number": number,
        "fallback_used": fallback,
        "profile_id": profile_id,
        "project_id": origin.project_id,
        "user_id": origin.user_id,
        "agent_span_id": origin.span_id,
    }


def _elapsed_ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)
