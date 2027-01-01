"""The session of ZAP: its contexts, its history, its site tree and its alerts.

ZAP has a single one. A new session is the only thing that isolates two uses: it erases
all of the above, with the cookies and the passwords that ZAP remembers.
"""

import json
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, cast
from uuid import UUID

from app.integrations.zap.client import ZapClient, ZapError
from app.integrations.zap.enums import ZapCheckStatus

# Of everything that this service creates: contexts, policies, rate limits and scripts.
OWN_PREFIX = "vunlera-"
_DEFAULT_CONTEXT = "Default Context"


def scan_name(scan_id: UUID) -> str:
    """Of the context of a scan, and of everything else that it creates in ZAP."""
    return f"{OWN_PREFIX}scan-{scan_id}"


def unreadable() -> ZapError:
    return ZapError(ZapCheckStatus.UNKNOWN_ERROR, "ZAP gave an unexpected answer.")


def quoted(text: str) -> str:
    """This text and nothing else, in a Java expression: as Pattern.quote does."""
    # The text cannot end its own quotation.
    return rf"\Q{text.replace(r'\E', r'\E\\E\Q')}\E"


def inside(prefix: str) -> str:
    """The addresses under an origin or a path, by whole segments. ZAP matches it whole."""
    return rf"{quoted(prefix.rstrip('/'))}([/?#].*)?"


@dataclass(frozen=True, slots=True)
class Visitor:
    """Who visits the application, and where: a context and one of its users. Without a
    user, anybody.
    """

    context: str
    context_id: str
    user: str | None = None
    user_id: str | None = None


class ZapSession:
    def __init__(self, zap: ZapClient, timeout_seconds: float) -> None:
        self._zap = zap
        self._timeout = timeout_seconds

    async def _call(
        self, kind: str, component: str, name: str, params: dict[str, str]
    ) -> dict[str, Any]:
        path = f"/JSON/{component}/{kind}/{name}/"
        body = await self._zap.post(path, params, self._timeout)
        try:
            content: Any = json.loads(body)
        except ValueError:
            raise unreadable() from None
        if not isinstance(content, dict):
            raise unreadable()
        return cast("dict[str, Any]", content)

    async def action(self, component: str, name: str, /, **params: str) -> dict[str, Any]:
        return await self._call("action", component, name, params)

    async def view(self, component: str, name: str, /, **params: str) -> dict[str, Any]:
        return await self._call("view", component, name, params)

    async def text(self, component: str, name: str, /, **params: str) -> str:
        """A view with a single value: ZAP writes them all as text."""
        found = list((await self.view(component, name, **params)).values())
        if len(found) != 1 or not isinstance(found[0], (str, int, bool)):
            raise unreadable()
        return str(found[0])

    async def number(self, component: str, name: str, /, **params: str) -> int:
        try:
            return int(await self.text(component, name, **params))
        except ValueError:
            raise unreadable() from None

    async def items(self, component: str, name: str, /, **params: str) -> list[Any]:
        """A view with a single list."""
        found = list((await self.view(component, name, **params)).values())
        if len(found) != 1 or not isinstance(found[0], list):
            raise unreadable()
        return cast("list[Any]", found[0])

    async def count_exchanges(self) -> int:
        return await self.number("core", "numberOfMessages", baseurl="")

    async def holds_foreign_work(self) -> bool:
        """True when a new session would erase a context that somebody else prepared.

        A history alone does not count: nobody could clear it in a ZAP without a window.
        """
        names = await self._contexts()
        return any(name != _DEFAULT_CONTEXT and not name.startswith(OWN_PREFIX) for name in names)

    async def holds(self, context: str) -> bool:
        """False: ZAP restarted, or opened another session. What it knew with it is gone."""
        return context in await self._contexts()

    async def _contexts(self) -> set[str]:
        return {str(name) for name in await self.items("context", "contextList")}

    async def open_context(
        self, name: str, included: Iterable[str], excluded: Iterable[str] = ()
    ) -> str:
        """Its number. The addresses are expressions, such as those of `inside`."""
        created = await self.action("context", "newContext", contextName=name)
        for pattern in included:
            await self.action("context", "includeInContext", contextName=name, regex=pattern)
        for pattern in excluded:
            await self.action("context", "excludeFromContext", contextName=name, regex=pattern)
        return str(created.get("contextId", ""))

    async def upload(self, file_name: str, content: str) -> str:
        """Its path on the machine of ZAP, which must allow the transfers."""
        body = await self._zap.post(
            "/OTHER/core/other/fileUpload/",
            {"fileName": file_name, "fileContents": content},
            self._timeout,
        )
        try:
            return str(json.loads(body)["Uploaded"])
        except (ValueError, KeyError, TypeError):
            raise unreadable() from None

    async def reset(self) -> None:
        """Forgets the contexts, the users, the history, the alerts and the cookies.

        A new session of ZAP 2.17 keeps the users, and gives the same numbers to the next
        contexts. A browser would sign in as the user of before, who has no password left.
        """
        for user in await self.items("users", "usersList"):
            await self.action(
                "users", "removeUser", contextId=str(user["contextId"]), userId=str(user["id"])
            )
        await self.action("core", "newSession", name="", overwrite="true")
