"""The official documentation of the alerts: https://www.zaproxy.org/docs/alerts/.

The site is built from the Markdown files of a public repository. Reading those instead
of the pages gives every field on its own, and one commit as the version of the whole.
"""

import re
from typing import Annotated, Any

import yaml
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
)

from app.integrations.github import DownloadError, Folder, read_folder, web_client
from app.integrations.zap.enums import ZapRisk

SITE = "https://www.zaproxy.org"
_API = "https://api.github.com/repos/zaproxy/zaproxy-website"
_FILES = "https://raw.githubusercontent.com/zaproxy/zaproxy-website"
_FOLDER = "site/content/docs/alerts"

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


class DocumentationError(DownloadError):
    """A page that is not in the expected format."""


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


async def download(plugin_ids: set[int]) -> Documentation:
    """Everything or an error, and only for these rules. Sends nothing about them."""
    folder = Folder(_API, _FILES, "main", _FOLDER)
    async with web_client("zap-rules-catalog") as http:
        read = await read_folder(
            http,
            folder,
            lambda files: [f"{ref}.md" for ref in alerts_of(plugin_ids, files)],
            _MAX_FILE_BYTES,
        )
    alerts = {
        ref: parse(ref, content)
        for ref, content in ((n.removesuffix(".md"), c) for n, c in read.files.items())
    }
    return Documentation(version=read.version, alerts=alerts)
