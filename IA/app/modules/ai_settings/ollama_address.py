"""One address policy for Ollama discovery, registration and editing."""

import re
from ipaddress import ip_address
from urllib.parse import urlsplit

from app.core.config import Settings
from app.core.exceptions import invalid

DEFAULT_ADDRESS = "http://127.0.0.1"


def ollama_origin(
    address: str, settings: Settings, *, port: int | None = None, field: str = "address"
) -> str:
    malformed = "Use an HTTP or HTTPS server address without credentials, query or fragment."
    try:
        parts = urlsplit(address)
        embedded_port = parts.port
    except ValueError:
        raise invalid(field, malformed) from None
    host = parts.hostname
    if (
        parts.scheme not in {"http", "https"}
        or not host
        or parts.path not in {"", "/", "/v1", "/v1/"}
        or any(char in address for char in "@?#\\%")
        or any(char.isspace() or not char.isprintable() for char in address)
        or parts.netloc.endswith(":")
    ):
        raise invalid(field, malformed)
    if port is not None and embedded_port is not None and port != embedded_port:
        raise invalid(field, "The address and port field must use the same port.")
    port = embedded_port if port is None else port
    if port is None or not 1 <= port <= 65535:
        raise invalid(field, "Enter a port from 1 to 65535.")
    if settings.is_production and parts.scheme != "https":
        raise invalid(field, "Ollama requires HTTPS in production.")

    try:
        ip = ip_address(host)
    except ValueError:
        if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host):
            raise invalid(field, malformed) from None
        local = host in {"localhost", "host.docker.internal"}
    else:
        # ::1 is also in a reserved range. Link-local holds the metadata servers of the clouds.
        unusable = ip.is_unspecified or ip.is_link_local or ip.is_multicast or ip.is_reserved
        if unusable and not ip.is_loopback:
            raise invalid(field, "Use a reachable Ollama server address.")
        local = ip.is_loopback or ip.is_private
        if ip.version == 6:
            host = f"[{host}]"
    approved = parts.hostname in settings.ollama_allowed_hosts
    if not approved and (settings.is_production or not local):
        raise invalid(field, "Add this server to OLLAMA_ALLOWED_HOSTS in the AI engine.")
    return f"{parts.scheme}://{host}:{port}"
