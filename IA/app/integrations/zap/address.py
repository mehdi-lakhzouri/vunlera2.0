"""Where ZAP may be. The API key is sent there, and an address chosen freely would
let its author reach the internal network through this service.
"""

from collections.abc import Iterable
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


def _origin(value: str) -> str | None:
    """The same, for an address that holds nothing else."""
    parts = urlsplit(value.strip()) if (origin := origin_of(value)) else None
    if parts is None or parts.path not in {"", "/"} or parts.query or parts.fragment:
        return None
    return origin


def is_approved(base_url: str, approved: Iterable[str]) -> bool:
    return base_url in {_origin(origin) for origin in approved}


def check_base_url(value: str, approved: Iterable[str]) -> str:
    origin = _origin(value)
    if origin is None:
        raise invalid("baseUrl", "must be http(s)://host:port, without credentials, path or query")
    if not is_approved(origin, approved):
        raise invalid("baseUrl", "is not one of the addresses in ZAP_ALLOWED_ORIGINS")
    return origin
