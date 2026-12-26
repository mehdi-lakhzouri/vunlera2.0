"""Signs in to an application with a profile, and proves it: for the tests of the profiles,
and for the scans.

A status 200, or ZAP being satisfied, proves nothing. Only the proof page does, once it
was seen without the account.
"""

import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from urllib.parse import urldefrag

from app.core.credentials import CredentialCipher, CredentialError
from app.core.logging import get_logger
from app.integrations.zap.address import origin_of
from app.integrations.zap.authentication import Exchange, Params, ZapAuthentication
from app.integrations.zap.client import ZapCallError
from app.integrations.zap.session import OWN_PREFIX
from app.modules.auth_profiles.enums import AuthMethod
from app.modules.auth_profiles.enums import AuthTestReason as Reason
from app.modules.auth_profiles.schemas import (
    AiConfiguration,
    BrowserConfiguration,
    Configuration,
    FormConfiguration,
    JsonConfiguration,
    ManualConfiguration,
    PageObservation,
    Verification,
    addresses,
    configuration_adapter,
)
from app.modules.auth_profiles.scripts import ScriptError, check_script, hash_of
from app.modules.auth_profiles.tables import AuthProfile

logger = get_logger(__name__)

# The methods for which the browsers of ZAP sign in too.
IN_BROWSER = frozenset({AuthMethod.BROWSER, AuthMethod.AI_ASSISTED})
_FIREFOX = "firefox-headless"
_MAX_REDIRECTIONS = 5
_HTML = re.compile(r"^content-type:[ \t]*text/html", re.IGNORECASE | re.MULTILINE)
_JSON = re.compile(r"^content-type:[ \t]*application/[\w.+-]*json", re.IGNORECASE | re.MULTILINE)
_CHALLENGE = re.compile(
    r"captcha|cf-turnstile|one[- ]time (code|password)|verification code|authenticator app"
    r"|two[- ](factor|step)|autocomplete=.one-time-code",
    re.IGNORECASE,
)
# An interface answers with a key or a code, such as "totp_token_required".
_JSON_CHALLENGE = re.compile(
    r'"[^"]{0,60}(captcha|totp|otp[-_ ]?(required|token|code)|mfa|2fa|two[-_ ]?(factor|step)'
    r'|second[-_ ]?factor|one[-_ ]time)[^"]{0,60}"',
    re.IGNORECASE,
)


class SigningError(Exception):
    """The sign-in cannot even be tried."""

    def __init__(self, reason: Reason) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(slots=True)
class Account:
    """Holds the credentials: never logged, never stored."""

    profile: AuthProfile
    configuration: Configuration
    verification: Verification
    origins: list[str]
    username: str = field(repr=False)
    password: str = field(repr=False)
    cookies: dict[str, str] = field(repr=False)

    @property
    def method(self) -> AuthMethod:
        return self.profile.method

    @property
    def secrets(self) -> list[str]:
        """What must not stay in a result. A short value would hide half of the texts."""
        return [value for value in (self.password, *self.cookies.values()) if len(value) >= 4]

    @property
    def uses_browser(self) -> bool:
        return self.method in IN_BROWSER

    @property
    def script(self) -> str | None:
        """The name of the approved script in ZAP."""
        approved = self.profile.script_content and self.profile.script_approved_at
        return f"{OWN_PREFIX}{self.profile.id}" if approved else None


def open_account(profile: AuthProfile, origins: list[str], cipher: CredentialCipher) -> Account:
    configuration = configuration_adapter.validate_python(profile.configuration)
    verification = Verification.model_validate(profile.verification)
    if any(origin_of(url) not in origins for _, url in addresses(configuration, verification)):
        raise SigningError(Reason.NOT_ALLOWED)
    try:
        secret = cipher.decrypt(profile.credential_ciphertext or "").get_secret_value()
    except CredentialError:
        raise SigningError(Reason.CREDENTIALS_UNREADABLE) from None
    return Account(profile, configuration, verification, origins, **json.loads(secret))


def look(exchange: Exchange, verification: Verification) -> PageObservation:
    body = exchange.response_body

    def holds(text: str | None) -> bool | None:
        return None if text is None else text in body

    return PageObservation(
        status=exchange.status,
        logged_in_text=verification.logged_in_text in body,
        logged_out_text=holds(verification.logged_out_text),
        identity_text=holds(verification.identity_text),
    )


# Before


async def look_without_account(zap: ZapAuthentication, account: Account) -> PageObservation:
    """What anybody sees on the proof page. To call outside any context."""
    try:
        found = await zap.request(account.verification.proof_url)
    except ZapCallError:
        raise SigningError(Reason.TARGET_UNREACHABLE) from None
    return look(found, account.verification)


async def leaves_scope(zap: ZapAuthentication, account: Account) -> str | None:
    """The origin outside the scope to which the login page redirects, before anything is
    typed there. A redirection made by a script of the page is only seen afterwards.
    """
    url: str | None = getattr(account.configuration, "login_url", None)
    for _ in range(_MAX_REDIRECTIONS):
        if url is None:
            return None
        if (origin := origin_of(url)) not in account.origins:
            return origin or "unknown"
        try:
            url = (await zap.request(urldefrag(url).url)).redirection
        except ZapCallError:
            raise SigningError(Reason.TARGET_UNREACHABLE) from None
    return None


# Signing in


def _method_of(account: Account, script: str | None) -> tuple[str, Params]:
    if script:
        return "clientScriptBasedAuthentication", {"scriptName": script}
    match account.configuration:
        case (BrowserConfiguration() | AiConfiguration()) as browser:
            fields = {
                "loginPageUrl": browser.login_url,
                "browserId": _FIREFOX,
                "loginPageWait": str(browser.wait_seconds),
            }
            if isinstance(browser, AiConfiguration):
                return "aiAssistedAuthentication", fields | {"hint": browser.hint}
            return "browserBasedAuthentication", fields
        case (FormConfiguration() | JsonConfiguration()) as form:
            kind = "json" if isinstance(form, JsonConfiguration) else "form"
            fields = {"loginUrl": form.login_url, "loginRequestData": form.request_body}
            return f"{kind}BasedAuthentication", fields
        case ManualConfiguration():
            return "manualAuthentication", {}
        case http:
            origin = origin_of(account.verification.proof_url) or ""
            scheme, _, host = origin.partition("://")
            name, _, port = host.partition(":")
            port = port or ("443" if scheme == "https" else "80")
            fields = {"hostname": name, "realm": http.realm, "port": port}
            return "httpAuthentication", fields


def _session_of(configuration: Configuration) -> tuple[str, Params]:
    """ZAP only detects the session of a browser."""
    match configuration:
        case BrowserConfiguration() | AiConfiguration():
            return "autoDetectSessionManagement", {}
        case JsonConfiguration(token_path=path) if path:
            token = f"{configuration.token_prefix}{{%json:{path}%}}"
            header = f"{configuration.token_header}:{token}"
            return "headerBasedSessionManagement", {"headers": header}
        case FormConfiguration() | JsonConfiguration() | ManualConfiguration():
            return "cookieBasedSessionManagement", {}
        case _:
            return "httpAuthSessionManagement", {}


async def load_approved_script(zap: ZapAuthentication, account: Account) -> str | None:
    profile = account.profile
    if account.script is None or profile.script_content is None:
        return None
    if hash_of(profile.script_content) != profile.script_hash:
        raise SigningError(Reason.SCRIPT_REFUSED)
    refuse_dangerous_script(account, profile.script_content)
    await zap.load_script(account.script, profile.script_content)
    return account.script


def refuse_dangerous_script(account: Account, content: str) -> None:
    try:
        check_script(content, account.origins, (account.username, account.password))
    except ScriptError as error:
        logger.warning(
            "Authentication script refused",
            event_type="auth_test.script_refused",
            reason=str(error),
        )
        raise SigningError(Reason.SCRIPT_REFUSED) from None


async def make_user(
    zap: ZapAuthentication, account: Account, context_id: str, script: str | None
) -> None:
    """The user of the context, with the credentials. Nothing is sent to the application."""
    await zap.configure(
        context_id,
        _method_of(account, script),
        _session_of(account.configuration),
        (account.verification.proof_url, account.verification.logged_in_text),
    )
    if account.method is AuthMethod.MANUAL:
        await zap.set_cookies(account.verification.proof_url, account.cookies)
    else:
        await zap.set_password(account.username, account.password)


async def sign_in(
    zap: ZapAuthentication, account: Account, context_id: str, script: str | None
) -> None:
    """Makes the user, and signs in. ZAP does not tell whether it worked: see `prove`."""
    await make_user(zap, account, context_id, script)
    if account.method is not AuthMethod.MANUAL:
        await zap.sign_in()


# After


@dataclass(frozen=True, slots=True)
class Proof:
    page: PageObservation
    # A session is open in the application, whoever it belongs to.
    signed_in: bool
    # None: it is the expected account.
    problem: Reason | None
    outside: tuple[str, ...] = ()
    # The cookies of an earlier use, which still open a session.
    leftover: str | None = field(default=None, repr=False)


async def check_session(zap: ZapAuthentication, account: Account) -> Proof:
    """Requests the proof page with the session of the user."""
    polled = await zap.poll(account.verification.proof_url)
    page = look(polled, account.verification)
    signed_in = (
        polled.poll_successful
        and page.logged_in_text
        and not page.logged_out_text
        and page.status < 400
    )
    problem = None
    if not signed_in:
        problem = Reason.LOGIN_FAILED
    elif page.identity_text is False:
        problem = Reason.IDENTITY_MISMATCH
    return Proof(page, signed_in, problem)


async def prove(
    zap: ZapAuthentication, account: Account, before: int, closed: str | None = None
) -> Proof:
    """After a sign-in. `before`: how many exchanges ZAP had when it started. `closed`:
    cookies that opened nothing just before it. If they do now, this sign-in did it.
    """
    proof = await check_session(zap, account)
    seen = await _review(zap, account.origins, before)
    if seen.outside:
        found = tuple(sorted(seen.outside)[:20])
        return Proof(proof.page, proof.signed_in, Reason.OUT_OF_SCOPE, found)
    unknown = _cookies(seen.leftover) - _cookies(closed)
    if seen.leftover and unknown and account.method is not AuthMethod.MANUAL:
        # The browser of ZAP starts empty, but ZAP adds the cookies of earlier uses to its
        # requests. If they still open a session, this sign-in proves nothing.
        replayed = await zap.request(account.verification.proof_url, cookie=seen.leftover)
        if look(replayed, account.verification).logged_in_text:
            problem = Reason.PREVIOUS_SESSION_ACTIVE
            return Proof(proof.page, True, problem, leftover=seen.leftover)
    if proof.problem is Reason.LOGIN_FAILED and seen.challenged:
        return Proof(proof.page, False, Reason.CHALLENGE)
    return proof


def _cookies(header: str | None) -> set[str]:
    return {pair.strip() for pair in (header or "").split(";")} - {""}


async def settle(zap: ZapAuthentication, account: Account, proof: Proof) -> Proof:
    """When an earlier use left a session, closes it, signs in once more and proves that."""
    if proof.leftover is None or not await _close_leftover(zap, account, proof.leftover):
        return proof
    before = await zap.count_exchanges()
    await zap.sign_in()
    return await prove(zap, account, before, closed=proof.leftover)


async def _close_leftover(zap: ZapAuthentication, account: Account, cookie: str) -> bool:
    """Signs out the session that earlier uses left. False: it is still open.

    An application that keeps its session number when somebody signs in gives the new
    session to these cookies: only a sign-in after this one can be proven.
    """
    logout = account.verification.logout_url
    if logout is None:
        return False
    # Also puts the proof page back as the one to poll: ZAP requests it after a sign-in.
    await sign_out(zap, account)
    await zap.request(logout, cookie=cookie)
    after = await zap.request(account.verification.proof_url, cookie=cookie)
    return after.status < 500 and not look(after, account.verification).logged_in_text


@dataclass(slots=True)
class _Review:
    outside: set[str] = field(default_factory=set[str])
    # The cookie that ZAP sent before any answer.
    leftover: str | None = None
    challenged: bool = False


async def _review(zap: ZapAuthentication, origins: Collection[str | None], before: int) -> _Review:
    """What ZAP really exchanged with the application."""
    seen, first = _Review(), True
    async for exchange in zap.exchanges(after=before):
        origin = origin_of(exchange.url)
        if origin not in origins:
            seen.outside.add(origin or "unknown")
            continue
        if first:
            first, seen.leftover = False, exchange.cookie
        if _HTML.search(exchange.response_header):
            # The last page decides.
            seen.challenged = bool(_CHALLENGE.search(exchange.response_body))
        elif exchange.sends_data and _JSON.search(exchange.response_header):
            seen.challenged = bool(_JSON_CHALLENGE.search(exchange.response_body))
    return seen


async def sign_out(zap: ZapAuthentication, account: Account) -> bool | None:
    """Closes the session in the application. None: it cannot be closed, or must survive, as
    a pasted one, which is used again.
    """
    if account.verification.logout_url is None or account.method is AuthMethod.MANUAL:
        return None
    await zap.poll(account.verification.logout_url)
    after = await zap.poll(account.verification.proof_url)
    return not look(after, account.verification).logged_in_text
