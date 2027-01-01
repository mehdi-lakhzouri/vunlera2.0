"""Gives the description of an API to ZAP, which then calls its operations.

What the sources of the add-ons openapi 59, graphql 0.36 and soap 33 tell:

- An import is one call, which lasts until the last request. ZAP cannot stop it, and goes on
  when nobody waits for its answer any more.
- It ignores the mode of ZAP, follows every redirection, and adds to the context what was not
  in there. So a description may only hold what the scan may call.
- The one of SOAP always answers OK. The one of GraphQL records nothing of what it sends when
  the schema comes from a file, so only the address of the API is of use.
- Only the one of OpenAPI takes a user.
"""

from app.integrations.zap.client import ZapClient
from app.integrations.zap.session import OWN_PREFIX, Visitor, ZapSession

# Of one import. ZAP waits up to 20 seconds for each answer of the application.
IMPORT_SECONDS = 600
# Always the same: ZAP cannot delete a file, so the next one replaces it.
_FILE = f"{OWN_PREFIX}api-description"


class ApiImporter(ZapSession):
    def __init__(self, zap: ZapClient) -> None:
        super().__init__(zap, IMPORT_SECONDS)

    async def openapi(self, content: str, visitor: Visitor) -> None:
        user = {} if visitor.user_id is None else {"userId": visitor.user_id}
        path = await self.upload(_FILE, content)
        await self.action("openapi", "importFile", file=path, contextId=visitor.context_id, **user)

    async def soap(self, content: str, most: int) -> None:
        path = await self.upload(_FILE, content)
        await self.action("soap", "importFile", file=path, maxMessages=str(most))

    async def graphql(self, address: str, most: int) -> None:
        """ZAP asks the API for its schema."""
        await self.action("graphql", "importUrl", endurl=address, maxMessages=str(most))

    async def forget(self) -> None:
        await self.upload(_FILE, "{}")
