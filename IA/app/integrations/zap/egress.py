"""Is ZAP kept inside the laboratory? It is asked to open public addresses.

The scope of ZAP is a logical filter: only the network can really hold it. Each answer
has to be a failure of the request itself. Anything else proves nothing.
"""

from enum import StrEnum

from app.integrations.zap.client import ZapCallError, ZapClient, ZapError
from app.integrations.zap.enums import ZapCheckStatus
from app.integrations.zap.session import ZapSession

# By address, and by name: a filter may only stop one of them. Both belong to services
# made to be reached by anyone, and get a single request without any data.
PUBLIC_ADDRESSES = ("http://1.1.1.1/", "https://example.com/")
# A network that drops the packets makes ZAP wait. One that rejects them does not.
PROBE_SECONDS = 100
# What ZAP answers when a request could not be made.
_FAILED = "internal_error"


class Egress(StrEnum):
    BLOCKED = "BLOCKED"
    OPEN = "OPEN"
    UNKNOWN = "UNKNOWN"


async def reach(client: ZapClient, url: str) -> Egress:
    """The network, seen from ZAP. Needs the standard mode: another one refuses."""
    zap = ZapSession(client, PROBE_SECONDS)
    try:
        await zap.action("core", "accessUrl", url=url, followRedirects="false")
    except ZapCallError as error:
        return Egress.BLOCKED if error.code == _FAILED else Egress.UNKNOWN
    except ZapError as error:
        if error.status is ZapCheckStatus.TIMEOUT:
            return Egress.UNKNOWN
        raise
    return Egress.OPEN
