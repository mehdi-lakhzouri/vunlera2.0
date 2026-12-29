"""Validated environment. Nothing else in the application reads os.environ."""

import re
from base64 import urlsafe_b64decode
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Any, Literal, Self
from urllib.parse import unquote, urlsplit
from uuid import UUID

from pydantic import (
    Field,
    PostgresDsn,
    RedisDsn,
    SecretStr,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

LogLevel = Literal["CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG"]
LogFormat = Literal["console", "json"]

MIN_SECRET_LENGTH = 32
_PLACEHOLDER = re.compile(r"change[-_]?me|replace|example", re.IGNORECASE)


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TESTING = "testing"
    PRODUCTION = "production"


_DEFAULT_LOG_LEVEL: dict[Environment, LogLevel] = {
    Environment.DEVELOPMENT: "DEBUG",
    Environment.TESTING: "WARNING",
    Environment.PRODUCTION: "INFO",
}


class ConfigurationError(RuntimeError):
    """The environment is incomplete or unsafe. Never repeats a value."""


class _EnvironmentSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        # `KEY=` means "not set", as in backend-next.
        env_ignore_empty=True,
        extra="ignore",
        frozen=True,
        hide_input_in_errors=True,
    )

    database_schema: str = Field(default="ai", pattern=r"^[a-z][a-z0-9_]{0,62}$")


class MigrationSettings(_EnvironmentSettings):
    """Read by Alembic and the bootstrap script only.

    The API and the worker never hold credentials that can change the schema.
    """

    database_migration_url: PostgresDsn


class Settings(_EnvironmentSettings):
    # Application
    app_env: Environment = Environment.DEVELOPMENT
    app_host: str = "127.0.0.1"
    app_port: int = Field(default=8000, ge=1, le=65535)
    app_reload: bool = False
    shutdown_timeout_seconds: int = Field(default=20, ge=1, le=300)

    # PostgreSQL
    database_url: PostgresDsn
    database_pool_size: int = Field(default=5, ge=1, le=100)
    database_max_overflow: int = Field(default=5, ge=0, le=100)
    database_statement_timeout_ms: int = Field(default=15_000, ge=100)

    # Redis and Qdrant
    redis_url: RedisDsn
    redis_key_prefix: str = Field(default="vunlera-ai:", min_length=1)
    qdrant_url: str | None = Field(default=None, pattern=r"^https?://")
    qdrant_api_key: SecretStr | None = None

    # Worker
    worker_concurrency: int = Field(default=2, ge=1, le=64)
    worker_soft_time_limit_seconds: int = Field(default=270, ge=1)
    worker_time_limit_seconds: int = Field(default=300, ge=2)
    worker_max_retries: int = Field(default=3, ge=0, le=20)
    worker_retry_backoff_seconds: int = Field(default=2, ge=1)
    worker_retry_backoff_max_seconds: int = Field(default=120, ge=1)
    worker_result_ttl_seconds: int = Field(default=3_600, ge=60)

    # One agent run. The limits of its profile and of the AI policy hold too.
    agent_max_steps: int = Field(default=8, ge=1, le=100)
    # Requests sent to a provider, with the retries and the fallback.
    agent_max_llm_calls: int = Field(default=3, ge=1, le=50)
    # Uses of a tool, each time that it runs.
    agent_max_tool_calls: int = Field(default=10, ge=1, le=100)
    # Each time that it runs: the wait for a person does not count.
    agent_timeout_seconds: int = Field(default=120, ge=5, le=3_600)
    agent_max_output_tokens: int = Field(default=1_024, ge=16)
    # Otherwise, only a local model reads the findings of a project.
    agent_cloud_confidential_data: bool = False
    agent_trace_retention_days: int = Field(default=30, ge=1, le=365)

    # LangSmith. Nothing leaves for it unless the export is on. The names LANGSMITH_TRACING and
    # LANGSMITH_ENDPOINT belong to its SDK, which would send the states: they are not used.
    langsmith_export: bool = False
    langsmith_api_key: SecretStr | None = None
    langsmith_region: Literal["us", "eu"] = "us"
    # Only for a key that belongs to an organization.
    langsmith_workspace_id: UUID | None = None
    langsmith_project: str = Field(default="agent-runs", pattern=r"^[\w][\w .-]{0,79}$")

    # Logging and documentation. The defaults depend on APP_ENV.
    log_level: LogLevel = "INFO"
    log_format: LogFormat = "json"
    swagger_enabled: bool = False

    # Security
    service_auth_secret: SecretStr
    service_auth_previous_secret: SecretStr | None = None
    service_auth_max_ttl_seconds: int = Field(default=60, ge=5, le=300)
    # Encrypts the API keys of the LLM providers and of ZAP. Losing it means entering them again.
    credential_encryption_key: SecretStr
    ollama_allowed_hosts: Annotated[tuple[str, ...], NoDecode] = ()
    # Where the MCP servers approved in the code are. See `app/modules/mcp/addresses.py`.
    mcp_server_urls: Annotated[dict[str, str], NoDecode] = Field(default_factory=dict[str, str])
    request_max_body_bytes: int = Field(default=1_048_576, ge=1_024)
    # Of an imported ZAP report. backend-next has the same limit.
    scan_report_max_bytes: int = Field(default=10_485_760, ge=1_024)
    request_timeout_seconds: float = Field(default=30, gt=0, le=600)

    @model_validator(mode="before")
    @classmethod
    def _apply_environment_defaults(cls, values: dict[str, Any]) -> dict[str, Any]:
        env = values.get("app_env", Environment.DEVELOPMENT)
        if env not in set(Environment):
            return values  # The field reports the invalid name.
        env = Environment(env)
        defaults = {
            "log_level": _DEFAULT_LOG_LEVEL[env],
            "log_format": "json" if env is Environment.PRODUCTION else "console",
            "swagger_enabled": env is not Environment.PRODUCTION,
        }
        return defaults | values

    @field_validator("ollama_allowed_hosts", mode="before")
    @classmethod
    def _split_hosts(cls, value: object) -> object:
        if isinstance(value, str):
            return tuple(host.strip().lower() for host in value.split(",") if host.strip())
        return value

    @field_validator("mcp_server_urls", mode="before")
    @classmethod
    def _split_servers(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        servers: dict[str, str] = {}
        for part in filter(None, (part.strip() for part in value.split(","))):
            name, separator, url = part.partition("=")
            if not separator or name.strip() in servers:
                raise ValueError("must look like name=url,other=url, with each name once")
            servers[name.strip()] = url.strip()
        return servers

    @field_validator("service_auth_secret", "service_auth_previous_secret")
    @classmethod
    def _check_secret_length(cls, secret: SecretStr | None) -> SecretStr | None:
        if secret is not None and len(secret.get_secret_value()) < MIN_SECRET_LENGTH:
            raise ValueError(f"must have at least {MIN_SECRET_LENGTH} characters")
        return secret

    @field_validator("credential_encryption_key")
    @classmethod
    def _check_encryption_key(cls, key: SecretStr) -> SecretStr:
        try:
            valid = len(urlsafe_b64decode(key.get_secret_value())) == 32
        except ValueError:
            valid = False
        if not valid:
            raise ValueError("must be 32 random bytes in URL-safe base64")
        return key

    @model_validator(mode="after")
    def _check_consistency(self) -> Self:
        problems: list[str] = []
        if self.worker_soft_time_limit_seconds >= self.worker_time_limit_seconds:
            problems.append(
                "WORKER_SOFT_TIME_LIMIT_SECONDS must be lower than WORKER_TIME_LIMIT_SECONDS"
            )
        problems.extend(_langsmith_problems(self))
        if self.is_production:
            problems.extend(_production_problems(self))
        if problems:
            raise ValueError("; ".join(problems))
        return self

    @property
    def is_production(self) -> bool:
        return self.app_env is Environment.PRODUCTION

    @property
    def is_development(self) -> bool:
        return self.app_env is Environment.DEVELOPMENT

    @property
    def service_auth_secrets(self) -> tuple[str, ...]:
        """Current secret first, then the one being rotated out."""
        candidates = (self.service_auth_secret, self.service_auth_previous_secret)
        return tuple(s.get_secret_value() for s in candidates if s is not None)


def _is_weak(password: str | None) -> bool:
    return not password or bool(_PLACEHOLDER.search(unquote(password)))


def _langsmith_problems(settings: Settings) -> list[str]:
    if not settings.langsmith_export:
        return []
    if settings.langsmith_api_key is None:
        return ["LANGSMITH_EXPORT needs LANGSMITH_API_KEY"]
    if settings.langsmith_api_key.get_secret_value().startswith("lsv2_pt_"):
        return ["LANGSMITH_API_KEY is a personal token: use a service key or a tracing key"]
    return []


def _production_problems(settings: Settings) -> list[str]:
    problems: list[str] = []
    if any(_PLACEHOLDER.search(secret) for secret in settings.service_auth_secrets):
        problems.append("SERVICE_AUTH_SECRET still holds a placeholder")
    if _is_weak(urlsplit(str(settings.database_url)).password):
        problems.append("DATABASE_URL needs a real password in production")
    # An open broker would let anyone on the network queue tasks.
    if _is_weak(urlsplit(str(settings.redis_url)).password):
        problems.append("REDIS_URL needs a real password in production")
    if settings.qdrant_url and settings.qdrant_api_key is None:
        problems.append("QDRANT_API_KEY is required with QDRANT_URL in production")
    if settings.log_format != "json":
        problems.append("LOG_FORMAT must be json in production")
    if settings.app_reload:
        problems.append("APP_RELOAD cannot be true in production")
    return problems


def describe_problems(error: ValidationError) -> list[str]:
    """Variable names and reasons only: a value could be a secret."""
    lines: list[str] = []
    for item in error.errors(include_input=False, include_url=False, include_context=False):
        name = "_".join(str(part) for part in item["loc"][:1]).upper()
        reason = item["msg"].removeprefix("Value error, ")
        lines.extend([f"{name}: {reason}"] if name else reason.split("; "))
    return lines


def _load[S: BaseSettings](settings_type: type[S], overrides: dict[str, Any]) -> S:
    try:
        return settings_type(**overrides)
    except ValidationError as error:
        details = "\n".join(f"- {line}" for line in describe_problems(error))
        # `from None`: the original error is not printed next to this one.
        raise ConfigurationError(f"Invalid environment configuration:\n{details}") from None


def load_settings(**overrides: Any) -> Settings:
    return _load(Settings, overrides)


def load_migration_settings(**overrides: Any) -> MigrationSettings:
    return _load(MigrationSettings, overrides)


@lru_cache
def get_settings() -> Settings:
    return load_settings()
