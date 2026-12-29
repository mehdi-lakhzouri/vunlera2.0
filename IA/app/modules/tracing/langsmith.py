"""Hands copies of the traces to LangSmith, over its REST API.

Not with its SDK, which waits for minutes when it is refused, writes a part of the key to the logs
and adds what it finds on the machine: its name, its variables, the author of the last commit. Here,
what is sent is what `export.py` builds, and nothing else.
"""

from http import HTTPStatus
from typing import Any, Self
from uuid import UUID

import httpx
from pydantic import BaseModel, TypeAdapter, ValidationError

from app.core.config import Settings
from app.modules.tracing.enums import ExportError

# https://docs.langchain.com/langsmith/create-account-api-key. No other address is ever used.
_API = {"us": "https://api.smith.langchain.com", "eu": "https://eu.api.smith.langchain.com"}
_WEB = {"us": "https://smith.langchain.com", "eu": "https://eu.smith.langchain.com"}
_TIMEOUT = httpx.Timeout(10, connect=5)

_CODES: dict[int, ExportError] = {
    HTTPStatus.UNAUTHORIZED: ExportError.KEY_REFUSED,
    HTTPStatus.FORBIDDEN: ExportError.KEY_REFUSED,
    HTTPStatus.REQUEST_TIMEOUT: ExportError.TIMEOUT,
    HTTPStatus.TOO_MANY_REQUESTS: ExportError.RATE_LIMITED,
}


class LangSmithError(Exception):
    def __init__(self, code: ExportError) -> None:
        super().__init__(code.value)
        self.code = code


class _Project(BaseModel):
    id: UUID
    tenant_id: UUID


def web_client(settings: Settings) -> httpx.AsyncClient:
    key = settings.langsmith_api_key
    headers = {"x-api-key": key.get_secret_value() if key else "", "User-Agent": "agent-traces"}
    if settings.langsmith_workspace_id:
        headers["X-Tenant-Id"] = str(settings.langsmith_workspace_id)
    return httpx.AsyncClient(
        base_url=_API[settings.langsmith_region],
        headers=headers,
        timeout=_TIMEOUT,
        follow_redirects=False,
    )


class LangSmith:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._http = web_client(settings)

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self._http.aclose()

    async def send(self, runs: list[dict[str, Any]]) -> None:
        """Whole runs, once and for all. Sent twice, they keep their identifiers."""
        try:
            answer = await self._http.post("/api/v1/runs/batch", json={"post": runs, "patch": []})
        except httpx.TimeoutException:
            raise LangSmithError(ExportError.TIMEOUT) from None
        except httpx.HTTPError:
            raise LangSmithError(ExportError.UNREACHABLE) from None
        # CONFLICT: LangSmith has them already.
        if answer.is_success or answer.status_code == HTTPStatus.CONFLICT:
            return
        if answer.is_server_error:
            raise LangSmithError(ExportError.UNAVAILABLE)
        raise LangSmithError(_CODES.get(answer.status_code, ExportError.REJECTED))

    async def project_url(self) -> str | None:
        """The page of the project. None: the key may only write, or the project is too new."""
        wanted = {"name": self._settings.langsmith_project, "limit": 1}
        try:
            answer = await self._http.get("/api/v1/sessions", params=wanted)
            answer.raise_for_status()
            found = TypeAdapter(list[_Project]).validate_json(answer.content)
        except (httpx.HTTPError, ValidationError):
            return None
        if not found:
            return None
        web = _WEB[self._settings.langsmith_region]
        return f"{web}/o/{found[0].tenant_id}/projects/p/{found[0].id}"
