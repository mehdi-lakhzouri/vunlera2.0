"""Compares what the MCP servers offer with what the code approves. Changes nothing.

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
        missing = [known.name for known in documents if known.uri not in offered]
        # Counted only: their names come from the server, and approve nothing.
        others = len(offered - {known.uri for known in documents})
        print(f"{name}: up, {len(documents) - len(missing)} approved, {others} not approved")
        for document in missing:
            print(f"  missing: {document}")
        healthy = healthy and not missing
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
