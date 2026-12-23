"""The official documentation of the alerts: https://www.zaproxy.org/docs/alerts/.

The site is built from the Markdown files of a public repository. Reading those instead
of the pages gives every field on its own, and one commit as the version of the whole.
"""

import asyncio
import re
from typing import Annotated, Any

import httpx
import yaml
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    TypeAdapter,
    ValidationError,
)

from app.integrations.zap.enums import ZapRisk

SITE = "https://www.zaproxy.org"
_API = "https://api.github.com/repos/zaproxy/zaproxy-website"
_FILES = "https://raw.githubusercontent.com/zaproxy/zaproxy-website"
_FOLDER = "site/content/docs/alerts"

_CONNECTIONS = 16
_ATTEMPTS = 2
_TIMEOUT = httpx.Timeout(10, pool=None)
_MAX_LISTING_BYTES = 2 * 1_048_576
_MAX_FILE_BYTES = 100_000
_ALERT_FILE = re.compile(r"(\d{1,9})(-\d{1,6})?\.md")
_ADD_ON = re.compile(r"/addOns/([A-Za-z0-9]{1,100})/")
_RISKS = {
    "high": ZapRisk.HIGH,
    "medium": ZapRisk.MEDIUM,
    "low": ZapRisk.LOW,
    "informational": ZapRisk.INFORMATIONAL,
    "info": ZapRisk.INFORMATIONAL,
}


class DocumentationError(Exception):
    """The message is ours, and shown to administrators."""


def _identifier(value: object) -> int | None:
    return value if isinstance(value, int) and 0 < value <= 100_000 else None


def _risk(value: object) -> ZapRisk | None:
    return _RISKS.get(str(value).strip().lower())


def _links(value: object) -> object:
    """They become links in a page: no other scheme."""
    if not isinstance(value, list):
        return value or []
    texts = [str(item).strip() for item in value]  # pyright: ignore[reportUnknownVariableType, reportUnknownArgumentType]
    return [text for text in texts if text.startswith(("https://", "http://"))]


def _help_url(value: object) -> str | None:
    return value if isinstance(value, str) and value.startswith(f"{SITE}/") else None


def _add_on(value: object) -> str | None:
    """The source file of the rule is the only place that names its add-on."""
    found = _ADD_ON.search(str(value))
    return found[1] if found else None


_Text = Annotated[str | None, AfterValidator(lambda value: (value or "").strip() or None)]
_Identifier = Annotated[int | None, BeforeValidator(_identifier)]


class AlertDocumentation(BaseModel):
    """Text of others: to be shown as text, never as HTML."""

    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=1, max_length=300)
    description: _Text = None
    solution: _Text = None
    risk: Annotated[ZapRisk | None, BeforeValidator(_risk)] = None
    cwe_id: _Identifier = Field(default=None, alias="cwe")
    wasc_id: _Identifier = Field(default=None, alias="wasc")
    reference_urls: Annotated[list[str], BeforeValidator(_links)] = Field(
        default=[], alias="references"
    )
    tags: Annotated[list[str], BeforeValidator(lambda value: value or [])] = Field(
        default=[], alias="alerttags"
    )
    add_on_id: Annotated[str | None, BeforeValidator(_add_on)] = Field(default=None, alias="code")
    help_url: Annotated[str | None, BeforeValidator(_help_url)] = Field(
        default=None, alias="help", max_length=300
    )


class Documentation(BaseModel):
    version: str
    alerts: dict[str, AlertDocumentation]


class _Commit(BaseModel):
    sha: str = Field(pattern=r"^[0-9a-f]{40}$")


class _File(BaseModel):
    path: str


class _Folder(BaseModel):
    tree: list[_File] = Field(min_length=1)
    truncated: bool


_COMMITS = TypeAdapter(Annotated[list[_Commit], Field(min_length=1)])


def parse(alert_ref: str, content: bytes) -> AlertDocumentation:
    try:
        _, front_matter, body = content.decode().replace("\r\n", "\n").split("---\n", 2)
        fields: Any = yaml.safe_load(front_matter)
        return AlertDocumentation.model_validate({**fields, "description": body.replace("\0", "")})
    except (ValueError, TypeError, yaml.YAMLError):  # ValidationError is a ValueError.
        raise DocumentationError(f"The documentation of {alert_ref} cannot be read.") from None


def alerts_of(plugin_ids: set[int], files: list[str]) -> list[str]:
    """The alerts of a rule have their own files: that of the rule only lists them."""
    single: dict[int, str] = {}
    several: dict[int, list[str]] = {}
    for file in files:
        found = _ALERT_FILE.fullmatch(file)
        if not found or (plugin_id := int(found[1])) not in plugin_ids:
            continue
        alert_ref = file.removesuffix(".md")
        if found[2]:
            several.setdefault(plugin_id, []).append(alert_ref)
        else:
            single[plugin_id] = alert_ref
    lists = ({plugin_id: [ref] for plugin_id, ref in single.items()} | several).values()
    return [alert_ref for refs in lists for alert_ref in refs]


async def _get(http: httpx.AsyncClient, url: str, max_bytes: int) -> bytes:
    for attempt in range(1, _ATTEMPTS + 1):
        try:
            async with http.stream("GET", url) as response:
                if response.status_code in {403, 429}:
                    raise DocumentationError(
                        "GitHub refuses more downloads for now. Try again in an hour."
                    )
                if response.status_code == 200:
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body += chunk
                        if len(body) > max_bytes:
                            raise DocumentationError("A documentation file is too large.")
                    return bytes(body)
                if response.status_code < 500:
                    break
        except httpx.HTTPError:
            pass  # One lost connection among hundreds must not stop everything.
        if attempt < _ATTEMPTS:
            await asyncio.sleep(0.5)
    raise DocumentationError("The official ZAP documentation cannot be downloaded.")


async def download(plugin_ids: set[int]) -> Documentation:
    """Everything or an error, and only for these rules. Sends nothing about them."""
    async with httpx.AsyncClient(
        timeout=_TIMEOUT,
        limits=httpx.Limits(max_connections=_CONNECTIONS),
        headers={"User-Agent": "zap-rules-catalog"},
    ) as http:
        try:
            query = f"path={_FOLDER}&sha=main&per_page=1"
            commits = await _get(http, f"{_API}/commits?{query}", _MAX_LISTING_BYTES)
            version = _COMMITS.validate_json(commits)[0].sha
            listing = await _get(http, f"{_API}/git/trees/{version}:{_FOLDER}", _MAX_LISTING_BYTES)
            folder = _Folder.model_validate_json(listing)
        except ValidationError:
            raise DocumentationError("GitHub does not answer as expected.") from None
        alert_refs = alerts_of(plugin_ids, [file.path for file in folder.tree])
        if folder.truncated or not alert_refs:
            raise DocumentationError("The list of the ZAP documentation is incomplete.")

        async def read(alert_ref: str) -> AlertDocumentation:
            url = f"{_FILES}/{version}/{_FOLDER}/{alert_ref}.md"
            return parse(alert_ref, await _get(http, url, _MAX_FILE_BYTES))

        try:
            async with asyncio.TaskGroup() as group:
                tasks = {ref: group.create_task(read(ref)) for ref in alert_refs}
        except ExceptionGroup as failures:
            raise failures.exceptions[0] from None
    return Documentation(version=version, alerts={ref: t.result() for ref, t in tasks.items()})
