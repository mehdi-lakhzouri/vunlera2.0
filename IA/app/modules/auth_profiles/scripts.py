"""Checks the Zest script that the AI of ZAP wrote, before anything replays it.

Only what ZAP generates is accepted: open one page, then click and type in it. Zest can
also send requests, run code or write files. None of it is known here, so it is refused.
"""

import hashlib
from collections.abc import Iterable
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pydantic.alias_generators import to_camel

from app.integrations.zap.address import origin_of

_MAX_BYTES = 64 * 1_024
_PLACEHOLDERS = {"{{username}}", "{{password}}"}

_Text = Annotated[str, Field(max_length=500)]


class ScriptError(Exception):
    pass


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", alias_generator=to_camel)


class _Statement(_Strict):
    index: int
    enabled: Literal[True]


class _Launch(_Statement):
    element_type: Literal["ZestClientLaunch"]
    window_handle: _Text
    browser_type: Literal["firefox"]
    url: _Text
    headless: Literal[True]
    # Any other profile could hold sessions, extensions or a proxy.
    profile_path: Literal[""]


class _OnElement(_Statement):
    window_handle: _Text
    type: Literal["cssSelector"]
    element: _Text
    wait_for_msec: int = Field(ge=0, le=20_000)


class _Act(_OnElement):
    element_type: Literal[
        "ZestClientElementScrollTo", "ZestClientElementClear", "ZestClientElementClick"
    ]


class _Type(_OnElement):
    element_type: Literal["ZestClientElementSendKeys"]
    value: _Text


class _Sleep(_Statement):
    element_type: Literal["ZestActionSleep"]
    milliseconds: int = Field(ge=0, le=20_000)


class _Tokens(_Strict):
    username: Literal[""]
    password: Literal[""]


class _Parameters(_Strict):
    token_start: Literal["{{"]
    token_end: Literal["}}"]
    tokens: _Tokens
    element_type: Literal["ZestVariables"]


class _Script(_Strict):
    about: _Text
    zest_version: _Text
    title: _Text
    type: Literal["StandAlone"]
    parameters: _Parameters
    statements: list[
        Annotated[_Launch | _Act | _Type | _Sleep, Field(discriminator="element_type")]
    ] = Field(min_length=2, max_length=80)
    authentication: list[Any] = Field(max_length=0)
    options: dict[Literal["statementDelay"], Annotated[str, Field(pattern=r"^\d{1,5}$")]]
    index: int
    enabled: Literal[True]
    element_type: Literal["ZestScript"]


def hash_of(content: str) -> str:
    return hashlib.sha256(content.encode()).hexdigest()


def check_script(content: str, origins: Iterable[str], secrets: Iterable[str]) -> None:
    if len(content.encode()) > _MAX_BYTES:
        raise ScriptError("too large")
    try:
        script = _Script.model_validate_json(content)
    except ValidationError as error:
        first = error.errors(include_input=False, include_url=False)[0]
        where = ".".join(str(part) for part in first["loc"])
        raise ScriptError(f"{where}: {first['type']}") from None
    first_statement, *others = script.statements
    if not isinstance(first_statement, _Launch) or any(isinstance(s, _Launch) for s in others):
        raise ScriptError("must open one page, first")
    if origin_of(first_statement.url) not in set(origins):
        raise ScriptError("opens an address outside the scope")
    typed = {statement.value for statement in others if isinstance(statement, _Type)}
    if not typed & _PLACEHOLDERS:
        raise ScriptError("does not type any credential")
    written = [first_statement.url, *(typed - _PLACEHOLDERS)]
    if any(secret in text for secret in secrets for text in written):
        raise ScriptError("holds a credential")
