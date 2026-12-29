"""Reads what the code approves on the MCP servers, and counts the rest. Changes nothing.

    uv run python -m app.modules.mcp

It is the health check of these servers. `/health` ignores them: the service works without them.
"""

import asyncio
import sys

from app.core.config import ConfigurationError, load_settings
from app.core.logging import configure_logging
from app.modules.mcp import catalog, client
from app.modules.mcp.addresses import server_urls


async def check(urls: dict[str, str]) -> bool:
    healthy = True
    for name in sorted(catalog.APPROVED.servers):
        if name not in urls:
            print(f"{name}: off, no address in MCP_SERVER_URLS")
            continue
        try:
            offered = await client.list_uris(urls[name])
        except client.McpCallError as error:
            print(f"{name}: {error.code}")
            healthy = False
            continue
        documents = [known for known in catalog.APPROVED.documents if known.server == name]
        # Counted only: their names come from the server, and approve nothing.
        others = len(offered - {known.uri for known in documents})
        print(f"{name}: up, {len(documents)} approved, {others} not approved")
        for document in documents:
            try:
                await client.read(urls[name], document)
                state = "OK"
            except client.McpCallError as error:
                state, healthy = error.code.value, False
            kind = "dynamic" if document.sha256 is None else "fixed"
            print(f"  {document.name} ({kind}): {state}")
    return healthy


def main() -> None:
    try:
        settings = load_settings()
        urls = server_urls(settings)
    except ConfigurationError as error:
        sys.exit(str(error))
    configure_logging(settings)
    if not catalog.APPROVED.servers:
        print("The code approves no MCP server.")
    if not asyncio.run(check(urls)):
        sys.exit(1)


if __name__ == "__main__":
    main()
