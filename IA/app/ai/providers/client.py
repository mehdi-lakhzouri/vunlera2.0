"""The only module that knows LiteLLM. One call here is one HTTP request at most."""

import asyncio
import os
from collections.abc import Sequence
from functools import lru_cache
from typing import Any

from pydantic import BaseModel

from app.ai.enums import ProviderType
from app.ai.errors import LlmError, LlmErrorCode
from app.ai.schemas.llm import Message, ModelTarget, ProviderReply, TokenUsage
from app.core.logging import get_logger

logger = get_logger(__name__)

# Looked up in this order: LiteLLM's classes inherit from one another.
_ERROR_CODES: tuple[tuple[str, LlmErrorCode, str], ...] = (
    ("AuthenticationError", LlmErrorCode.AUTHENTICATION, "The provider refused the API key."),
    ("PermissionDeniedError", LlmErrorCode.AUTHENTICATION, "The API key has no access to it."),
    ("NotFoundError", LlmErrorCode.MODEL_NOT_FOUND, "The provider does not know this model."),
    ("RateLimitError", LlmErrorCode.RATE_LIMITED, "The provider limits the requests."),
    ("Timeout", LlmErrorCode.TIMEOUT, "The provider did not answer in time."),
    ("ContextWindowExceededError", LlmErrorCode.CONTEXT_TOO_LONG, "The request is too long."),
    ("ContentPolicyViolationError", LlmErrorCode.CONTENT_FILTERED, "The provider filtered it."),
    ("BadRequestError", LlmErrorCode.INVALID_REQUEST, "The provider refused the request."),
    ("APIConnectionError", LlmErrorCode.UNAVAILABLE, "The provider cannot be reached."),
    ("InternalServerError", LlmErrorCode.UNAVAILABLE, "The provider is failing."),
    ("ServiceUnavailableError", LlmErrorCode.UNAVAILABLE, "The provider is unavailable."),
    ("BadGatewayError", LlmErrorCode.UNAVAILABLE, "The provider is unavailable."),
)


@lru_cache
def _import_litellm() -> Any:
    # Read by LiteLLM when it is imported. PRODUCTION: it does not load our .env file.
    # LOCAL_MODEL_COST_MAP: it does not download its price list.
    os.environ["LITELLM_MODE"] = "PRODUCTION"
    os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "True"
    import litellm  # noqa: PLC0415

    litellm.suppress_debug_info = True
    litellm.turn_off_message_logging = True
    return litellm


def _name(provider_type: ProviderType, identifier: str) -> str:
    return f"{provider_type.lower()}/{identifier}"


async def _litellm() -> Any:
    """The import takes seconds: done away from the event loop."""
    return await asyncio.to_thread(_import_litellm)


async def preload() -> None:
    """
    Imports LiteLLM while the service starts. Otherwise the first request that needs
    it, such as registering a model, waits for the import and backend-next gives up.
    """
    try:
        await _litellm()
    except Exception:  # the first real call raises it again, and handles it
        logger.warning("LiteLLM could not be preloaded", event_type="llm.preload_failed")


def _translate(litellm: Any, exc: Exception) -> LlmError:
    for name, code, message in _ERROR_CODES:
        if isinstance(exc, getattr(litellm.exceptions, name)):
            return LlmError(code, message)
    return LlmError(LlmErrorCode.UNKNOWN, "The call failed for an unexpected reason.")


async def _send(target: ModelTarget, function: str, **parameters: Any) -> Any:
    litellm = await _litellm()
    model = _name(target.provider_type, target.model_identifier)
    try:
        # LiteLLM's own timeout restarts with each chunk received: this one is final.
        async with asyncio.timeout(target.timeout_seconds):
            return await getattr(litellm, function)(
                model=model,
                api_key=target.api_key.get_secret_value(),
                api_base=target.base_url,
                timeout=target.timeout_seconds,
                # Every attempt is budgeted and logged by LlmService: no hidden retry.
                num_retries=0,
                max_retries=0,
                **parameters,
            )
    except TimeoutError:
        raise LlmError(LlmErrorCode.TIMEOUT, "The provider did not answer in time.") from None
    except Exception as exc:
        error = _translate(litellm, exc)
        # The text of the exception may quote the prompt or the key: only its type.
        logger.warning(
            "The provider call failed",
            event_type="llm.provider_error",
            model=model,
            error_code=error.code.value,
            reason=type(exc).__name__,
            provider_status=getattr(exc, "status_code", None),
        )
        raise error from None


def _usage(response: Any) -> TokenUsage | None:
    usage = getattr(response, "usage", None)
    if not usage or not usage.prompt_tokens:
        return None
    return TokenUsage(usage.prompt_tokens, usage.completion_tokens or 0)


async def complete(
    target: ModelTarget, messages: Sequence[Message], schema: type[BaseModel] | None = None
) -> ProviderReply[str]:
    options: dict[str, Any] = {"max_tokens": target.max_output_tokens}
    if target.temperature is not None:
        options["temperature"] = target.temperature
    if schema is not None:
        options["response_format"] = schema
    response = await _send(
        target, "acompletion", messages=[m.model_dump() for m in messages], **options
    )
    choice = response.choices[0]
    if choice.finish_reason == "content_filter":
        raise LlmError(LlmErrorCode.CONTENT_FILTERED, "The provider filtered the answer.")
    return ProviderReply(
        choice.message.content or "", _usage(response), truncated=choice.finish_reason == "length"
    )


async def embed(target: ModelTarget, texts: Sequence[str]) -> ProviderReply[list[list[float]]]:
    response = await _send(target, "aembedding", input=list(texts))
    vectors = [item["embedding"] for item in response.data]
    if len(vectors) != len(texts):
        raise LlmError(LlmErrorCode.INVALID_OUTPUT, "The provider did not embed every text.")
    return ProviderReply(vectors, _usage(response))


async def count_tokens(target: ModelTarget, text: str) -> int:
    """An estimate: the tokenizers of some providers are not public."""
    litellm = await _litellm()
    model = _name(target.provider_type, target.model_identifier)
    return await asyncio.to_thread(litellm.token_counter, model=model, text=text)


async def supports_temperature(
    provider_type: ProviderType, identifier: str, temperature: float
) -> bool:
    litellm = await _litellm()
    try:
        litellm.utils.get_optional_params(
            model=identifier,
            custom_llm_provider=provider_type.lower(),
            temperature=temperature,
        )
    except litellm.exceptions.UnsupportedParamsError:
        return False
    return True


async def known_model(provider_type: ProviderType, identifier: str) -> dict[str, Any] | None:
    """Limits, prices and capabilities from LiteLLM's catalog, if the model is in it."""
    litellm = await _litellm()
    try:
        return dict(litellm.get_model_info(_name(provider_type, identifier)))
    except litellm.exceptions.ModelNotMappedError:
        return None


async def close() -> None:
    """Needed at the end of every event loop: LiteLLM would reuse its dead connections."""
    if _import_litellm.cache_info().currsize:
        litellm = _import_litellm()
        await litellm.close_litellm_async_clients()
        litellm.in_memory_llm_clients_cache.flush_cache()
