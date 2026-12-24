"""Validate the address of the ZAP instance configured by an administrator."""

from ipaddress import ip_address
from urllib.parse import urlsplit

from app.core.exceptions import invalid

_DEFAULT_PORTS = {"http": 80, "https": 443}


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
