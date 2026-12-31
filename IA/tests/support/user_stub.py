# ruff: noqa: ARG002, N802, N803 -- the names and the parameters are those of the ZAP API.
"""A user of ZAP during a scan, and an application whose session may end at any time. A part
of scan_stub.py. The sign-in itself is tested with sign_in_stub.py.
"""

from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qsl

from tests.support.attack_stub import OK
from tests.support.login_app import PASSWORD, PROOF, USERNAME

ACCOUNT = "/account"
_PAGE = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n"


@dataclass
class UserStub:
    # The application
    account_page: str = f"<h1>{PROOF}</h1>"
    proof_is_public: bool = False
    # Path to the address where it sends the browser.
    redirections: dict[str, str] = field(default_factory=dict[str, str])
    # How many times it lets the user in. None: always.
    accepted: int | None = None
    signed_in: bool = False
    # The session is a token in a header, which ZAP must find in what the browser received.
    uses_token: bool = False
    # It keeps the number of the session of the browser, whoever signs in, and ZAP still
    # holds that number from an earlier use.
    keeps_sessions: bool = False
    # How many looks at the proof page before the session ends. None: it does not.
    looks: int | None = None

    # How many times the proof page answers that the application is overloaded.
    overloaded: int = 0

    # ZAP
    user: dict[str, Any] = field(default_factory=dict[str, Any])
    # Every user of the context: a new session forgets the context, and keeps them.
    users: list[dict[str, Any]] = field(default_factory=list[dict[str, Any]])
    scripts: dict[str, str] = field(default_factory=dict[str, str])
    files: dict[str, str] = field(default_factory=dict[str, str])
    file_transfer: bool = True
    # What else the browser requests while it signs in.
    also_visits: list[str] = field(default_factory=list[str])

    # Given by scan_stub.py
    messages: list[str] = field(default_factory=list[str])
    browser_pages: list[str] = field(default_factory=list[str])
    client_map: set[str] = field(default_factory=set[str])
    contexts: dict[str, dict[str, Any]] = field(default_factory=dict[str, dict[str, Any]])

    def finds_tokens(self) -> bool:
        raise NotImplementedError

    def _exchange(self, url: str, *, signed_in: bool = False) -> dict[str, str]:
        header, body = _PAGE, "<form><input name='password'></form>"
        for path, location in self.redirections.items():
            if url.endswith(path):
                header, body = f"HTTP/1.1 302 Found\r\nLocation: {location}\r\n\r\n", ""
        if url.endswith(ACCOUNT) and (signed_in or self.proof_is_public):
            body = self.account_page
        cookie = "Cookie: sid=earlier\r\n" if self.keeps_sessions else ""
        request = f"GET {url} HTTP/1.1\r\nHost: app.lab:3000\r\n{cookie}\r\n"
        return {"requestHeader": request, "responseHeader": header, "responseBody": body}

    def _core_messages(self, baseurl: str, start: str, count: str) -> Any:
        first = int(start) - 1
        return {"messages": [self._exchange(u) for u in self.messages[first : first + int(count)]]}

    def _core_sendRequest(self, request: str, followRedirects: str) -> Any:
        """With the cookie of the earlier use."""
        url = request.split()[1]
        if url.endswith("/logout"):
            self.signed_in = False
        return {"sendRequest": [self._exchange(url, signed_in=self.signed_in)]}

    # The context and its user

    def _sessionManagement_setSessionManagementMethod(self, **method: str) -> Any:
        self.user = {"session": method["methodName"]}
        return OK

    def _authentication_setAuthenticationMethod(self, **method: str) -> Any:
        self.user["method"] = method["authMethodName"]
        self.user["config"] = dict(parse_qsl(method["authMethodConfigParams"]))
        for user in self.users:
            user["password"] = None
        return OK

    def _authentication_setLoggedInIndicator(self, **indicator: str) -> Any:
        text = indicator["loggedInIndicatorRegex"]
        self.user["indicator"] = text.removeprefix("\\Q").removesuffix("\\E")
        return OK

    def _context_setContextCheckingStrategy(self, **strategy: str) -> Any:
        self.user["poll"] = strategy["pollUrl"]
        return OK

    def _users_newUser(self, contextId: str, name: str) -> Any:
        self.user["name"] = name
        self.users.append({"name": name, "id": "7", "contextId": contextId, "password": None})
        return {"userId": "7"}

    def _users_usersList(self) -> Any:
        return {"usersList": list(self.users) if len(self.contexts) > 1 else []}

    def _users_removeUser(self, contextId: str, userId: str) -> Any:
        self.users.pop(0)
        return OK

    def browser_signs_in(self, name: str) -> bool:
        """The browsers take the first user of that name."""
        return next(user for user in self.users if user["name"] == name)["password"] is not None

    def _users_setAuthenticationCredentials(self, **params: str) -> Any:
        self.user |= dict(parse_qsl(params["authCredentialsConfigParams"]))
        self.users[-1]["password"] = self.user["password"]
        return OK

    def _users_setUserEnabled(self, **_: str) -> Any:
        return OK

    def _users_setCookie(self, **cookie: str) -> Any:
        self.signed_in = True
        return OK

    def _users_authenticateAsUser(self, **_: str) -> Any:
        """Always OK, as the real one."""
        self.messages += [self.user["config"].get("loginUrl", "http://app.lab:3000/login")]
        self.messages += self.also_visits
        known = (self.user["username"], self.user["password"]) == (USERNAME, PASSWORD)
        detected = self.user["session"].startswith("autoDetect")
        if self.uses_token and detected and not self.finds_tokens():
            return OK
        if known and self.accepted != 0:
            if self.user["method"].startswith("browser"):
                self.client_map.update(self.browser_pages)
            self.signed_in = True
            self.accepted = None if self.accepted is None else self.accepted - 1
        return OK

    def _users_pollAsUser(self, contextId: str, userId: str) -> Any:
        url = self.user["poll"]
        if url.endswith("/logout"):
            self.signed_in = False
        if self.looks is not None:
            self.looks -= 1
            self.signed_in = self.signed_in and self.looks >= 0
        self.messages.append(url)
        found = self._exchange(url, signed_in=self.signed_in)
        if self.overloaded:
            self.overloaded -= 1
            busy = {"responseHeader": "HTTP/1.1 503 Service Unavailable\r\n\r\n"}
            found |= busy | {"responseBody": ""}
        return found | {
            "pollSuccessful": str(self.user["indicator"] in found["responseBody"]).lower()
        }

    # The scripts

    def _core_fileDownload(self, fileName: str) -> Any:
        return {"code": "illegal_parameter" if self.file_transfer else "bad_other"}

    def _core_fileUpload(self, fileName: str, fileContents: str) -> Any:
        self.files[fileName] = fileContents
        return {"Uploaded": f"/scripts/{fileName}"}

    def _script_load(self, scriptName: str, fileName: str, **_: str) -> Any:
        self.scripts[scriptName] = self.files[fileName.removeprefix("/scripts/")]
        return OK

    def _script_remove(self, scriptName: str) -> Any:
        del self.scripts[scriptName]
        return OK
