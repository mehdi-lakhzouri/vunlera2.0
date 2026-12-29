"""Where the approved servers are. Only the environment says it, never a request or a model."""

import re
from ipaddress import ip_address
from urllib.parse import urlsplit

from app.core.addresses import is_unusable
from app.core.config import ConfigurationError, Settings
from app.modules.mcp import catalog

# The last label starts with a letter: `2130706433` and `127.1` are addresses for some resolvers.
_HOST_NAME = re.compile(r"(?:[a-z0-9_-]+\.)*[a-z][a-z0-9_-]*")
_LOCAL_NAMES = frozenset({"localhost", "host.docker.internal"})


def server_urls(settings: Settings) -> dict[str, str]:
    """By name. A server without an address is off. The errors never repeat an address."""
    problems: list[str] = []
    for name, url in settings.mcp_server_urls.items():
        if name not in catalog.APPROVED.servers:
            problems.append("- MCP_SERVER_URLS: names a server that the code does not approve")
        elif problem := _problem(url, production=settings.is_production):
            problems.append(f"- MCP_SERVER_URLS: the address of '{name}' {problem}")
    if problems:
        raise ConfigurationError("Invalid environment configuration:\n" + "\n".join(problems))
    return settings.mcp_server_urls


def _problem(url: str, *, production: bool) -> str | None:
    malformed = "must be http(s)://host[:port]/path, without credentials, query or fragment"
    try:
        parts = urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        return malformed
    if (
        parts.scheme not in {"http", "https"}
        or not host
        or port == 0
        or any(char in url for char in "@?#\\%")
        or any(char.isspace() or not char.isprintable() for char in url)
    ):
        return malformed
    try:
        ip = ip_address(host)
    except ValueError:
        if not _HOST_NAME.fullmatch(host):
            return malformed
        local = host in _LOCAL_NAMES
    else:
        if is_unusable(ip):
            return "cannot be the one of a server"
        local = ip.is_loopback or ip.is_private
    if parts.scheme != "https" and (production or not local):
        return "must use HTTPS"
    return None
