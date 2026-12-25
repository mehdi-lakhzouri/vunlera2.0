"""The validated scope: as regular expressions for ZAP, and as a check of what it did.

Paths are compared by whole segments, as backend-next does: `/api` covers `/api/users`
but not `/apiary`.
"""

import posixpath
import re
from urllib.parse import unquote, urlsplit

from app.integrations.zap.address import origin_of
from app.integrations.zap.session import inside
from app.modules.scans.configuration import ScanScope


def _covers(prefix: str, path: str) -> bool:
    return prefix in {"/", path} or path.startswith(f"{prefix}/")


def _plain(path: str) -> str:
    """`/a/%2e%2e/admin//` and `/admin` are the same page for most servers."""
    return posixpath.normpath(re.sub(r"/+", "/", f"/{unquote(path)}"))


class Perimeter:
    def __init__(self, scope: ScanScope) -> None:
        self._scope = scope
        self._included = [_plain(path) for path in scope.include_paths]
        self._excluded = [_plain(path) for path in scope.exclude_paths]

    def included_patterns(self) -> list[str]:
        return self._patterns(self._scope.include_paths)

    def excluded_patterns(self) -> list[str]:
        return self._patterns(self._scope.exclude_paths)

    def _patterns(self, paths: list[str]) -> list[str]:
        return [inside(f"{o}{path}") for o in self._scope.allowed_origins for path in paths]

    def allows_origin(self, url: str) -> bool:
        return origin_of(url) in self._scope.allowed_origins

    def excludes(self, url: str) -> bool:
        path = _plain(urlsplit(url).path)
        return any(_covers(excluded, path) for excluded in self._excluded)

    def holds(self, url: str) -> bool:
        if not self.allows_origin(url) or self.excludes(url):
            return False
        path = _plain(urlsplit(url).path)
        return any(_covers(included, path) for included in self._included)
