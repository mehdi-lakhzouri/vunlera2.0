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


class Named(BaseModel):
    """A project or a dataset."""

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
        await self.write("POST", "/api/v1/runs/batch", {"post": runs, "patch": []})

    async def write(self, method: str, path: str, body: object) -> None:
        """Every value has its identifier: what LangSmith has already is not a failure."""
        try:
            answer = await self._http.request(method, path, json=body)
        except httpx.TimeoutException:
            raise LangSmithError(ExportError.TIMEOUT) from None
        except httpx.HTTPError:
            raise LangSmithError(ExportError.UNREACHABLE) from None
        if answer.is_success or answer.status_code == HTTPStatus.CONFLICT:
            return
        if answer.is_server_error:
            raise LangSmithError(ExportError.UNAVAILABLE)
        raise LangSmithError(_CODES.get(answer.status_code, ExportError.REJECTED))

    async def find(self, path: str, name: str) -> Named | None:
        """None: there is none, or the key may only write."""
        try:
            answer = await self._http.get(path, params={"name": name, "limit": 1})
            answer.raise_for_status()
            found = TypeAdapter(list[Named]).validate_json(answer.content)
        except (httpx.HTTPError, ValidationError):
            return None
        return found[0] if found else None

    async def project_url(self) -> str | None:
        """The page of the project. None: the key may only write, or the project is too new."""
        project = await self.find("/api/v1/sessions", self._settings.langsmith_project)
        if project is None:
            return None
        return f"{self.organization_url(project)}/projects/p/{project.id}"

    def organization_url(self, of: Named) -> str:
        return f"{_WEB[self._settings.langsmith_region]}/o/{of.tenant_id}"
