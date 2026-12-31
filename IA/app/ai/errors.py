"""Failures of an LLM call, under codes that are safe to store and to show."""

from enum import StrEnum


class LlmErrorCode(StrEnum):
    # The provider refused or failed.
    AUTHENTICATION = "AUTHENTICATION"
    MODEL_NOT_FOUND = "MODEL_NOT_FOUND"
    RATE_LIMITED = "RATE_LIMITED"
    TIMEOUT = "TIMEOUT"
    UNAVAILABLE = "UNAVAILABLE"
    INVALID_REQUEST = "INVALID_REQUEST"
    CONTEXT_TOO_LONG = "CONTEXT_TOO_LONG"
    CONTENT_FILTERED = "CONTENT_FILTERED"
    OUTPUT_TRUNCATED = "OUTPUT_TRUNCATED"
    INVALID_OUTPUT = "INVALID_OUTPUT"
    THINKING_NOT_DISABLED = "THINKING_NOT_DISABLED"
    CANCELLED = "CANCELLED"
    UNKNOWN = "UNKNOWN"

    # Vunlera refused before calling anyone.
    NOT_CONFIGURED = "NOT_CONFIGURED"
    AI_DISABLED = "AI_DISABLED"
    TOO_MANY_TOKENS = "TOO_MANY_TOKENS"
    BUDGET_EXCEEDED = "BUDGET_EXCEEDED"
    TOO_MANY_REQUESTS = "TOO_MANY_REQUESTS"
    TOO_MANY_CONCURRENT_REQUESTS = "TOO_MANY_CONCURRENT_REQUESTS"
    CALL_LIMIT_REACHED = "CALL_LIMIT_REACHED"


# The same call may succeed a moment later.
RETRYABLE = frozenset(
    {
        LlmErrorCode.RATE_LIMITED,
        LlmErrorCode.TIMEOUT,
        LlmErrorCode.UNAVAILABLE,
        LlmErrorCode.INVALID_OUTPUT,
    }
)
# The policy counts the requests of everybody: a background job waits for its turn.
BUSY = frozenset({LlmErrorCode.TOO_MANY_REQUESTS, LlmErrorCode.TOO_MANY_CONCURRENT_REQUESTS})
# Another model may succeed. The other failures come from the request itself.
FALLBACK = RETRYABLE | {LlmErrorCode.AUTHENTICATION, LlmErrorCode.MODEL_NOT_FOUND}


class LlmError(Exception):
    """The message is ours. What the provider answered may quote the prompt or the key."""

    def __init__(self, code: LlmErrorCode, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
