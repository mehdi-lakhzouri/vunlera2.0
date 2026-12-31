"""The callbacks: some weaknesses only show when the application calls a server back.

ZAP has a server for that, always on, which some rules use whatever is chosen here. The
application must be able to reach it: that is the address that an ADMIN gives.

Other rules only work with a server outside ZAP, which understands more than HTTP: an
Interactsh server. They are never given the server of ZAP instead: ZAP would run them with
payloads that cannot work, and call them complete.

The address and the server stay in ZAP after a scan, because its API cannot empty them. Only
the choice of the service is given back: see borrowing.py.
"""

from dataclasses import dataclass
from typing import Any, cast

from app.core.credentials import CredentialCipher, CredentialError
from app.integrations.zap.borrowing import NO_CALLBACKS
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.enums import ZapCallbackProblem, ZapCallbackService, ZapCheckStatus
from app.integrations.zap.session import ZapSession, unreadable
from app.integrations.zap.tables import ZapSettings

ADD_ON = "oast"
# The rules of ZAP 2.17 that send nothing without a public service.
PUBLIC_ONLY = {40043: "Log4Shell", 40047: "Text4Shell"}
# Those that prove nothing without a callback. Others, such as XXE, have more than one way.
CALLBACKS_ONLY = {40031: "Out of band XSS", 40046: "Server-side request forgery"}

_INTERACTSH = "Interactsh"
_STATISTICS = {
    ZapCallbackService.PRIVATE: "stats.oast.callback",
    ZapCallbackService.PUBLIC: "stats.oast.interactsh",
}
# The smallest that ZAP accepts.
_POLL_SECONDS = 10
# How long a late call may take to arrive, once the attack is over. ZAP hears its own server
# at once, and asks a public one now and then.
WAIT_SECONDS = {ZapCallbackService.PRIVATE: 10, ZapCallbackService.PUBLIC: 3 * _POLL_SECONDS}
# The API of ZAP refuses an empty token. A server that asks for none does not read it.
_NO_TOKEN = "none"  # noqa: S105


@dataclass(frozen=True, slots=True)
class CallbackCounts:
    """Since ZAP started."""

    sent: int
    received: int


def problem_of(row: ZapSettings | None) -> ZapCallbackProblem | None:
    """Why the chosen service cannot be used yet."""
    if row is None or row.callback_service is ZapCallbackService.OFF:
        return None
    if row.add_ons is not None and all(add_on["id"] != ADD_ON for add_on in row.add_ons):
        return ZapCallbackProblem.ADD_ON_MISSING
    if row.callback_service is ZapCallbackService.PRIVATE and row.callback_address is None:
        return ZapCallbackProblem.ADDRESS_MISSING
    return None


def ready_service(row: ZapSettings | None) -> ZapCallbackService | None:
    """The one that a scan uses."""
    if row is None or row.add_ons is None or problem_of(row) is not None:
        return None
    return None if row.callback_service is ZapCallbackService.OFF else row.callback_service


def name_for_rules(service: ZapCallbackService | None) -> str:
    """What ZAP is told to give the rules that want a server outside it."""
    return _INTERACTSH if service is ZapCallbackService.PUBLIC else NO_CALLBACKS


async def set_up(zap: ZapSession, row: ZapSettings, cipher: CredentialCipher) -> None:
    """Gives ZAP what the chosen service needs."""
    service = ready_service(row)
    if service is ZapCallbackService.PRIVATE:
        await _listen(zap, str(row.callback_address), str(row.callback_port))
    elif service is ZapCallbackService.PUBLIC:
        await _ask(zap, str(row.callback_server), _token(row, cipher))


async def _listen(zap: ZapSession, address: str, port: str) -> None:
    current = await _set_of(zap, "oast", "getCallbackOptions")
    if (current.get("remoteAddress"), str(current.get("port"))) == (address, port):
        # Otherwise its server would restart for nothing.
        return
    await zap.action(
        "oast",
        "setCallbackOptions",
        localAddress=str(current.get("localAddress") or "0.0.0.0"),  # noqa: S104
        remoteAddress=address,
        port=port,
    )


async def _ask(zap: ZapSession, server: str, token: str) -> None:
    # Twice: ZAP only applies a new rhythm at the next change.
    for _ in range(2):
        await zap.action(
            "oast",
            "setInteractshOptions",
            server=server,
            pollInSecs=str(_POLL_SECONDS),
            authToken=token,
        )


def _token(row: ZapSettings, cipher: CredentialCipher) -> str:
    if row.callback_token_ciphertext is None:
        return _NO_TOKEN
    try:
        return cipher.decrypt(row.callback_token_ciphertext).get_secret_value()
    except CredentialError:
        raise ZapError(
            ZapCheckStatus.UNKNOWN_ERROR,
            "The stored token of the callback server cannot be decrypted: enter it again.",
        ) from None


async def count(zap: ZapSession, service: ZapCallbackService) -> CallbackCounts | None:
    """None: this ZAP counts nothing."""
    prefix = _STATISTICS[service]
    try:
        found = await _set_of(zap, "stats", "stats", keyPrefix=prefix)
    except ZapCallError:
        return None
    try:
        return CallbackCounts(
            sent=int(found.get(f"{prefix}.payloadsGenerated", 0)),
            received=int(found.get(f"{prefix}.interactions", 0)),
        )
    except (TypeError, ValueError):
        raise unreadable() from None


async def _set_of(zap: ZapSession, component: str, name: str, /, **params: str) -> dict[str, Any]:
    """A view with a single set of values."""
    found = list((await zap.view(component, name, **params)).values())
    if len(found) != 1 or not isinstance(found[0], dict):
        raise unreadable()
    return cast("dict[str, Any]", found[0])
