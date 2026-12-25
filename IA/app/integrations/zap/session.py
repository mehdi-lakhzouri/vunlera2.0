"""The session of ZAP: its contexts, its history, its site tree and its alerts.

ZAP has a single one. A new session is the only thing that isolates two uses: it erases
all of the above, with the cookies and the passwords that ZAP remembers.
"""

import json
from typing import Any, cast

from app.integrations.zap.client import ZapClient, ZapError
from app.integrations.zap.enums import ZapCheckStatus

# Of every context that this service creates.
CONTEXT_PREFIX = "vunlera-"
_DEFAULT_CONTEXT = "Default Context"


def unreadable() -> ZapError:
    return ZapError(ZapCheckStatus.UNKNOWN_ERROR, "ZAP gave an unexpected answer.")


def inside(prefix: str) -> str:
    """The addresses under an origin or a path, by whole segments. ZAP matches it whole."""
    # As Pattern.quote does in Java: the text cannot end its own quotation.
    quoted = prefix.rstrip("/").replace(r"\E", r"\E\\E\Q")
    return rf"\Q{quoted}\E([/?#].*)?"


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
        """True when a new session would erase what somebody else did in this ZAP."""
        names = {str(name) for name in await self.items("context", "contextList")}
        ours = {name for name in names if name.startswith(CONTEXT_PREFIX)}
        if names - ours - {_DEFAULT_CONTEXT}:
            return True
        # Those of a use that was interrupted.
        return not ours and await self.count_exchanges() > 0

    async def reset(self) -> None:
        """Forgets the contexts, the users, the history, the alerts and the cookies."""
        await self.action("core", "newSession", name="", overwrite="true")
