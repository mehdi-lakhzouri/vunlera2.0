"""How ZAP signs in to an application: contexts, users and sessions.

Checked with ZAP 2.17.1 and authhelper 0.45. Three things to know:

- `authenticateAsUser` answers OK even when the sign-in fails. Only what an application
  then shows to the user proves anything.
- `getAuthenticationSession` and the answer of `authenticateAsUser` hold credentials: the
  first is never called, the second never read.
- ZAP remembers session tokens in one place for all contexts. Only a new ZAP session
  forgets them, and also erases the passwords from its history.
"""

import json
import re
from collections.abc import AsyncIterator, Mapping
from typing import Any, cast
from urllib.parse import urlencode, urlsplit

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.integrations.zap.client import ZapClient, ZapError
from app.integrations.zap.enums import ZapCheckStatus

CONTEXT_PREFIX = "vunlera-auth-"
_DEFAULT_CONTEXT = "Default Context"
_ZEST = "Mozilla Zest"
_SCRIPT_TYPE = "authentication"
_PAGE = 5

type Params = Mapping[str, str]


class Exchange(BaseModel):
    """A request and its answer. Holds secrets: never logged, never stored."""

    model_config = ConfigDict(extra="ignore")

    request_header: str = Field(alias="requestHeader")
    response_header: str = Field(alias="responseHeader")
    response_body: str = Field(alias="responseBody")
    poll_successful: bool = Field(default=False, alias="pollSuccessful")

    @property
    def url(self) -> str:
        return self.request_header.split(" ", 2)[1]

    @property
    def status(self) -> int:
        """0: nothing was sent. ZAP adds such entries for the folders of its site tree."""
        parts = self.response_header.split(None, 2)
        return int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0

    @property
    def cookie(self) -> str | None:
        found = re.search(r"^cookie:[ \t]*(\S.*?)\r?$", self.request_header, re.I | re.M)
        return found[1] if found else None


def _unreadable() -> ZapError:
    return ZapError(ZapCheckStatus.UNKNOWN_ERROR, "ZAP gave an unexpected answer.")


class ZapAuthentication:
    """One context, for one sign-in. Starts and ends with a new ZAP session."""

    def __init__(self, zap: ZapClient, name: str, timeout_seconds: float) -> None:
        self._zap = zap
        self._name = f"{CONTEXT_PREFIX}{name}"
        self._timeout = timeout_seconds
        self._context = self._user = ""

    async def _call(self, kind: str, component: str, name: str, /, **params: str) -> dict[str, Any]:
        path = f"/JSON/{component}/{kind}/{name}/"
        body = await self._zap.post(path, params, self._timeout)
        try:
            content: Any = json.loads(body)
        except ValueError:
            raise _unreadable() from None
        if not isinstance(content, dict):
            raise _unreadable()
        return cast("dict[str, Any]", content)

    async def _action(self, component: str, name: str, /, **params: str) -> dict[str, Any]:
        return await self._call("action", component, name, **params)

    async def _view(self, component: str, name: str, /, **params: str) -> dict[str, Any]:
        return await self._call("view", component, name, **params)

    # The ZAP session

    async def holds_foreign_work(self) -> bool:
        """True when a new session would erase what somebody else did in this ZAP."""
        contexts = (await self._view("context", "contextList")).get("contextList")
        if not isinstance(contexts, list):
            raise _unreadable()
        names = {str(name) for name in cast("list[Any]", contexts)}
        ours = {name for name in names if name.startswith(CONTEXT_PREFIX)}
        if names - ours - {_DEFAULT_CONTEXT}:
            return True
        # Those of a test that was interrupted.
        return not ours and await self.count_exchanges() > 0

    async def reset(self) -> None:
        """Forgets the contexts, the users, the history and the session tokens."""
        await self._action("core", "newSession", name="", overwrite="true")

    # Exchanges

    @staticmethod
    def _exchange(content: object) -> Exchange:
        try:
            return Exchange.model_validate(content)
        except ValidationError:
            raise _unreadable() from None

    async def request(self, url: str, cookie: str | None = None) -> Exchange:
        """Requests a page outside any context, without following a redirection."""
        if cookie is None:
            answer = await self._action("core", "accessUrl", url=url, followRedirects="false")
            found = answer.get("accessUrl")
        else:
            lines = [f"GET {url} HTTP/1.1", f"Host: {urlsplit(url).netloc}", f"Cookie: {cookie}"]
            answer = await self._action(
                "core",
                "sendRequest",
                request="\r\n".join([*lines, "", ""]),
                followRedirects="false",
            )
            found = answer.get("sendRequest")
        return self._exchange(cast("list[Any]", found)[0] if isinstance(found, list) else None)

    async def count_exchanges(self) -> int:
        try:
            return int(
                (await self._view("core", "numberOfMessages", baseurl=""))["numberOfMessages"]
            )
        except (KeyError, ValueError):
            raise _unreadable() from None

    async def exchanges(self, after: int) -> AsyncIterator[Exchange]:
        """What ZAP really sent, in order. A blocked request is not in there."""
        start = after + 1
        while True:
            page = await self._view(
                "core", "messages", baseurl="", start=str(start), count=str(_PAGE)
            )
            messages: list[Any] = page.get("messages") or []
            for message in messages:
                exchange = self._exchange(message)
                if exchange.status:
                    yield exchange
            if len(messages) < _PAGE:
                return
            start += _PAGE

    # The context

    async def configure(
        self,
        origins: list[str],
        method: tuple[str, Params],
        session: tuple[str, Params],
        proof: tuple[str, str],
    ) -> None:
        created = await self._action("context", "newContext", contextName=self._name)
        self._context = str(created.get("contextId", ""))
        for origin in origins:
            await self._action(
                "context",
                "includeInContext",
                contextName=self._name,
                regex=rf"\Q{origin}\E([/?#].*)?",
            )
        await self._action(
            "sessionManagement",
            "setSessionManagementMethod",
            contextId=self._context,
            methodName=session[0],
            methodConfigParams=urlencode(session[1]),
        )
        await self._action(
            "authentication",
            "setAuthenticationMethod",
            contextId=self._context,
            authMethodName=method[0],
            authMethodConfigParams=urlencode(method[1]),
        )
        url, text = proof
        await self._action(
            "authentication",
            "setLoggedInIndicator",
            contextId=self._context,
            loggedInIndicatorRegex=rf"\Q{text}\E",
        )
        # After the method, which resets it.
        await self._poll_at(url)
        user = await self._action("users", "newUser", contextId=self._context, name=self._name)
        self._user = str(user.get("userId", ""))

    async def _poll_at(self, url: str) -> None:
        await self._action(
            "context",
            "setContextCheckingStrategy",
            contextName=self._name,
            checkingStrategy="POLL_URL",
            pollUrl=url,
            pollData="",
            pollHeaders="",
            pollFrequency="60",
            pollFrequencyUnits="SECONDS",
        )

    async def _as_user(self, name: str, /, **params: str) -> dict[str, Any]:
        return await self._action(
            "users", name, contextId=self._context, userId=self._user, **params
        )

    async def set_password(self, username: str, password: str) -> None:
        params = urlencode({"username": username, "password": password})
        await self._as_user("setAuthenticationCredentials", authCredentialsConfigParams=params)
        await self._as_user("setUserEnabled", enabled="true")

    async def set_cookies(self, url: str, cookies: Params) -> None:
        """Opens the session without any sign-in: asking for one would erase it."""
        parts = urlsplit(url)
        for name, value in cookies.items():
            await self._as_user(
                "setCookie",
                domain=parts.hostname or "",
                name=name,
                value=value,
                path="/",
                secure="true" if parts.scheme == "https" else "false",
            )

    async def sign_in(self) -> None:
        await self._as_user("authenticateAsUser")

    async def poll(self, url: str | None = None) -> Exchange:
        """Requests the proof page, or another one, with the session of the user."""
        if url is not None:
            await self._poll_at(url)
        return self._exchange(await self._as_user("pollAsUser"))

    # Scripts

    async def generated_script(self) -> str | None:
        """The name of the script that replaced the AI method: it does once it succeeds."""
        answer = await self._view(
            "authentication", "getAuthenticationMethod", contextId=self._context
        )
        method = answer.get("method")
        if not isinstance(method, dict):
            return None
        return cast("dict[str, Any]", method).get("scriptName")

    async def ai_answered(self) -> bool:
        """False: ZAP has no model, or could not reach it."""
        answer = await self._view("stats", "allSitesStats", keyPrefix="stats.auth.ai")
        return "stats.auth.ai." in json.dumps(answer)

    async def download_script(self, name: str) -> str:
        body = await self._zap.post(
            "/OTHER/core/other/fileDownload/", {"fileName": f"{name}.zst"}, self._timeout
        )
        return body.decode()

    async def load_script(self, name: str, content: str) -> None:
        body = await self._zap.post(
            "/OTHER/core/other/fileUpload/",
            {"fileName": f"{name}.zst", "fileContents": content},
            self._timeout,
        )
        try:
            path = str(json.loads(body)["Uploaded"])
        except (ValueError, KeyError, TypeError):
            raise _unreadable() from None
        await self._action(
            "script",
            "load",
            scriptName=name,
            scriptType=_SCRIPT_TYPE,
            scriptEngine=_ZEST,
            fileName=path,
        )

    async def remove_script(self, name: str) -> None:
        await self._action("script", "remove", scriptName=name)
