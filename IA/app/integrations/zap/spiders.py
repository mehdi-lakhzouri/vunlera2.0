"""The spiders of ZAP. One interface for both, whose APIs differ.

- `status` is a percentage. It goes back when a spider finds more pages, and is 100 only
  once the spider has stopped, for whatever reason.
- The traditional spider tells what it requested. The client spider does not: what it
  adds to the site tree is all that shows its work.
- The maximum duration of the client spider only bounds its queue: the browsers that
  are open go on for a while. The caller has to keep a longer deadline.
"""

from typing import Any, Protocol, cast

from app.integrations.zap.session import Visitor, ZapSession, unreadable

_STOPPED = 100


def _flag(value: bool) -> str:
    return str(value).lower()


class Work(Protocol):
    """Something that ZAP does on its own, once started."""

    async def progress(self, scan: str) -> int | None:
        """A percentage. None: it stopped."""
        ...


class _Spider:
    component: str

    def __init__(self, zap: ZapSession) -> None:
        self._zap = zap

    async def _start(self, action: str = "scan", /, **params: str) -> str:
        # ZAP names its answer after the call.
        scan = (await self._zap.action(self.component, action, **params)).get(action)
        if not isinstance(scan, str) or not scan.isdigit():
            raise unreadable()
        return scan

    async def progress(self, scan: str) -> int | None:
        percentage = await self._zap.number(self.component, "status", scanId=scan)
        return None if percentage >= _STOPPED else max(0, percentage)


class TraditionalSpider(_Spider):
    """Its other limits are options of ZAP: see borrowing.py."""

    component = "spider"

    def __init__(self, zap: ZapSession, *, max_children: int) -> None:
        super().__init__(zap)
        self._max_children = max_children

    async def start(self, url: str, visitor: Visitor) -> str:
        options = {
            "url": url,
            "maxChildren": str(self._max_children),
            "recurse": "true",
            "subtreeOnly": "false",
        }
        if visitor.user_id is None:
            return await self._start(contextName=visitor.context, **options)
        return await self._start(
            "scanAsUser", contextId=visitor.context_id, userId=visitor.user_id, **options
        )

    async def results(self, scan: str) -> list[dict[str, Any]]:
        """The requests it made: `method`, `url`, `statusCode`, `processed`."""
        for part in await self._zap.items("spider", "fullResults", scanId=scan):
            if isinstance(part, dict) and "urlsInScope" in part:
                found = cast("dict[str, list[dict[str, Any]]]", part)["urlsInScope"]
                return [item for item in found if item.get("processed") == "true"]
        raise unreadable()

    async def ignores_scope(self) -> bool:
        """ZAP has a list of domains that this spider visits whatever the context."""
        domains = await self._zap.items("spider", "domainsAlwaysInScope")
        return any(str(domain.get("enabled")).lower() == "true" for domain in domains)


class ClientSpider(_Spider):
    """As a user, it signs in by itself in each browser. ZAP only does it for the methods
    that use a browser: with another one it says nothing, and explores as anybody.
    """

    component = "clientSpider"

    def __init__(self, zap: ZapSession, *, browser: str, max_depth: int, browsers: int) -> None:
        super().__init__(zap)
        self._options = {
            "browser": browser,
            "maxCrawlDepth": str(max_depth),
            "numberOfBrowsers": str(browsers),
        }

    async def start(self, url: str, visitor: Visitor) -> str:
        user = {} if visitor.user is None else {"userName": visitor.user}
        return await self._start(
            url=url,
            contextName=visitor.context,
            subtreeOnly="false",
            # Blocks what is out of the scope. By default ZAP lets the browser load it.
            scopeCheck="STRICT",
            logoutAvoidance=_flag(True),
            **self._options,
            **user,
        )
