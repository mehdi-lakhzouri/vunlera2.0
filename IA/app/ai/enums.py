"""Values shared by the tables, the API and the LLM service."""

from enum import StrEnum


class ProviderType(StrEnum):
    """The value in lower case is LiteLLM's name for the provider."""

    OPENAI = "OPENAI"
    ANTHROPIC = "ANTHROPIC"
    GEMINI = "GEMINI"
    XAI = "XAI"


class ProviderStatus(StrEnum):
    """Result of the last connection test with the current credentials."""

    UNTESTED = "UNTESTED"
    CONNECTED = "CONNECTED"
    FAILED = "FAILED"


class ModelType(StrEnum):
    CHAT = "CHAT"
    EMBEDDING = "EMBEDDING"


class ProfileName(StrEnum):
    """What a feature asks for. An administrator decides which model answers."""

    FAST = "FAST"
    REASONING = "REASONING"
    REPORTING = "REPORTING"
    EMBEDDING = "EMBEDDING"

    @property
    def model_type(self) -> ModelType:
        return ModelType.EMBEDDING if self is ProfileName.EMBEDDING else ModelType.CHAT


class ThinkingMode(StrEnum):
    """DEFAULT sends nothing: the provider decides, as before the setting existed."""

    DEFAULT = "DEFAULT"
    ENABLED = "ENABLED"
    DISABLED = "DISABLED"


class UsageStatus(StrEnum):
    """PENDING: the attempt is running, or its process died."""

    PENDING = "PENDING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
