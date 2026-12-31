"""Validate the address of the ZAP instance configured by an administrator."""

import re
from ipaddress import ip_address
from urllib.parse import urlsplit

from app.core.exceptions import invalid

_DEFAULT_PORTS = {"http": 80, "https": 443}
_HOST = re.compile(r"[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?")
# A wrong IP address must not pass for a name.
_NUMBERS = re.compile(r"[0-9.]+")


def origin_of(url: str) -> str | None:
    """The canonical `scheme://host[:port]` of an address, or None when it is not one."""
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError:
        return None
    if parts.scheme not in _DEFAULT_PORTS or not parts.hostname or "@" in parts.netloc:
        return None
    host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
    suffix = "" if port in {None, _DEFAULT_PORTS[parts.scheme]} else f":{port}"
    return f"{parts.scheme}://{host}{suffix}"


def parse_origin(value: str) -> str | None:
    """The same, for an address that holds nothing else."""
    parts = urlsplit(value.strip()) if (origin := origin_of(value)) else None
    if parts is None or parts.path not in {"", "/"} or "?" in value or "#" in value:
        return None
    return origin


def check_callback_server(value: str) -> str:
    """ZAP calls it, never this service. HTTPS, because it gets a token."""
    origin = parse_origin(value)
    host = urlsplit(origin).hostname if origin else None
    if not origin or not origin.startswith("https://") or not host or not _HOST.fullmatch(host):
        raise invalid("server", "must be https://host, without credentials, path or query")
    return origin


def check_callback_address(value: str) -> str:
    """Of ZAP, as the application sees it. ZAP adds the scheme and the port."""
    host = value.strip()
    try:
        address = ip_address(host)
    except ValueError:
        if _HOST.fullmatch(host) and not _NUMBERS.fullmatch(host):
            return host
        raise invalid("address", "must be a name or an IP address, without a port") from None
    if address.is_unspecified or address.is_multicast or address.is_link_local:
        raise invalid("address", "must be an address that the application can call")
    return host


def check_base_url(value: str, *, production: bool) -> str:
    origin = parse_origin(value)
    if origin is None or any(char.isspace() or not char.isprintable() for char in value.strip()):
        raise invalid("baseUrl", "must be http(s)://host:port, without credentials, path or query")
    if production and not origin.startswith("https://"):
        raise invalid("baseUrl", "must use HTTPS in production")
    parts = urlsplit(origin)
    host = parts.hostname or ""
    if not host or any(char in host for char in "\\%*") or parts.port == 0:
        raise invalid("baseUrl", "must have a valid host and port")
    try:
        address = ip_address(host)
    except ValueError:
        return origin
    if address.is_link_local or address.is_multicast or address.is_unspecified:
        raise invalid("baseUrl", "must be a reachable ZAP host")
    return origin
