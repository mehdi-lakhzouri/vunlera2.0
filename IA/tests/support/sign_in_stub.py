# ruff: noqa: ARG002, N802, N803 -- the names and the parameters are those of the ZAP API.
"""What ZAP does to sign in, as observed with ZAP 2.17.1, and an application to sign in to."""

import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qsl
from uuid import uuid4

from tests.support.login_app import PASSWORD, PROOF, TOKEN, USERNAME

APP = "http://app.lab:8000"
_HTML = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n"
_REDIRECTION = "HTTP/1.1 302 Found\r\nLocation: /login\r\n\r\n"
_LOGIN = "<form><input name='username'><input name='password'></form>"


def statement(kind: str, **fields: Any) -> dict[str, Any]:
    return fields | {"enabled": True, "elementType": kind}


def zest(*statements: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """The script that ZAP writes for a login page."""
    here = {"windowHandle": "windowHandle1"}
    field_of = here | {"type": "cssSelector", "element": "#who", "waitForMsec": 0}
    default = (
        statement(
            "ZestClientLaunch",
            **here,
            browserType="firefox",
            url=f"{APP}/two-steps",
            headless=True,
            profilePath="",
        ),
        statement("ZestClientElementSendKeys", **field_of, value="{{username}}"),
        statement("ZestClientElementSendKeys", **field_of, value="{{password}}"),
        statement("ZestClientElementClick", **field_of),
    )
    return {
        "about": "This is a Zest script.",
        "zestVersion": "0.8",
        "title": "AI Auth - app.lab:8000",
        "type": "StandAlone",
        "parameters": {
            "tokenStart": "{{",
            "tokenEnd": "}}",
            "tokens": {"username": "", "password": ""},
            "elementType": "ZestVariables",
        },
        "statements": [s | {"index": i + 1} for i, s in enumerate(statements or default)],
        "authentication": [],
        "options": {"statementDelay": "1000"},
        "index": 0,
        "enabled": True,
        "elementType": "ZestScript",
    } | changes


@dataclass
class SignInStub:
    # The application
    page: str = f"<h1>{PROOF}</h1>"
    proof_is_public: bool = False
    # It renews the session on every page, as many do.
    renews_sessions: bool = False
    # It keeps the number of the session of the browser, whoever signs in.
    keeps_sessions: bool = False
    login_page: str = _LOGIN
    # Where the browser also goes.
    also_visits: list[str] = field(default_factory=list[str])
    sessions: set[str] = field(default_factory=set[str])

    # ZAP
    contexts: dict[str, dict[str, Any]] = field(default_factory=lambda: {"Default Context": {}})
    messages: list[dict[str, str]] = field(default_factory=list[dict[str, str]])
    scripts: dict[str, str] = field(default_factory=dict[str, str])
    files: dict[str, str] = field(default_factory=dict[str, str])
    # The cookies that ZAP keeps until it stops, whatever happens.
    cookie: str | None = None
    model: str | None = "good"
    generated: str = field(default_factory=lambda: json.dumps(zest()))
    # Path to the number of times it fails.
    failures: dict[str, int] = field(default_factory=dict[str, int])
    # Called before the answer, to change something in the middle of a test.
    hooks: dict[str, Callable[[], None]] = field(default_factory=dict[str, Callable[[], None]])
    delays: dict[str, float] = field(default_factory=dict[str, float])
    calls: list[str] = field(default_factory=list[str])
    ai_answers: int = 0
    file_transfer: bool = True

    @property
    def context(self) -> dict[str, Any]:
        return list(self.contexts.values())[-1]

    def post(self, path: str, body: str) -> tuple[int, Any]:
        _, kind, component, _, name, _ = path.split("/")
        self.calls.append(f"{component}/{name}")
        time.sleep(self.delays.get(f"{component}/{name}", 0))
        if hook := self.hooks.get(f"{component}/{name}"):
            hook()
        if self.failures.get(f"{component}/{name}", 0) > 0:
            self.failures[f"{component}/{name}"] -= 1
            return 500, {"code": "internal_error", "message": "Internal Error"}
        handler = getattr(self, f"_{kind.lower()}_{component}_{name}", None)
        params = dict(parse_qsl(body, keep_blank_values=True))
        if name in {"fileDownload", "fileUpload"} and not self.file_transfer:
            return 200, {"code": "bad_other", "message": "Bad Other"}
        if name == "fileDownload" and params["fileName"] not in self.files:
            return 200, {
                "code": "illegal_parameter",
                "message": "Provided parameter has illegal value",
            }
        return 200, handler(**params) if handler else {"Result": "OK"}

    # Requests

    def _send(
        self, method: str, path: str, cookie: str | None = None, bearer: str | None = None
    ) -> dict[str, str]:
        url = path if "://" in path else f"{APP}{path}"
        session = (cookie or "").removeprefix("sid=")
        signed_in = session in self.sessions or bearer == TOKEN
        answer, body = _HTML, self.login_page
        if "/account" in url:
            if signed_in or self.proof_is_public:
                body = self.page
            else:
                answer, body = _REDIRECTION, ""
        if "/logout" in url:
            self.sessions.discard(session)
        header = f"{method} {url} HTTP/1.1\r\nHost: app.lab:8000\r\n"
        message = {
            "requestHeader": header + (f"Cookie: {cookie}\r\n" if cookie else "") + "\r\n",
            "responseHeader": answer,
            "responseBody": body,
        }
        self.messages.append(message)
        return message

    def _json_core_accessUrl(self, url: str, followRedirects: str) -> Any:
        return {"accessUrl": [self._send("GET", url)]}

    def _json_core_sendRequest(self, request: str, followRedirects: str) -> Any:
        lines = request.split("\r\n")
        cookie = next(line[8:] for line in lines if line.startswith("Cookie: "))
        return {"sendRequest": [self._send("GET", lines[0].split()[1], cookie)]}

    def _json_core_newSession(self, name: str, overwrite: str) -> Any:
        self.contexts = {"Default Context": {}}
        self.messages.clear()
        self.ai_answers = 0
        return {"Result": "OK"}

    def _json_core_numberOfMessages(self, baseurl: str) -> Any:
        return {"numberOfMessages": str(len(self.messages))}

    def _json_core_messages(self, baseurl: str, start: str, count: str) -> Any:
        first = int(start) - 1
        return {"messages": self.messages[first : first + int(count)]}

    # Contexts and users

    def _json_context_contextList(self) -> Any:
        return {"contextList": list(self.contexts)}

    def _json_context_newContext(self, contextName: str) -> Any:
        self.contexts[contextName] = {"password": {}, "session": None}
        return {"contextId": "2"}

    def _json_context_setContextCheckingStrategy(self, **params: str) -> Any:
        self.context["poll"] = params["pollUrl"]
        return {"Result": "OK"}

    def _json_authentication_setLoggedInIndicator(self, **params: str) -> Any:
        self.context["text"] = params["loggedInIndicatorRegex"][2:-2]
        return {"Result": "OK"}

    def _json_authentication_setAuthenticationMethod(self, **params: str) -> Any:
        self.context["method"] = params["authMethodName"]
        self.context["config"] = dict(
            parse_qsl(params["authMethodConfigParams"], keep_blank_values=True)
        )
        return {"Result": "OK"}

    def _json_authentication_getAuthenticationMethod(self, contextId: str) -> Any:
        return {"method": {"scriptName": self.context["config"].get("scriptName")}}

    def _json_users_newUser(self, contextId: str, name: str) -> Any:
        self.context["user"] = name
        return {"userId": "7"}

    def _json_users_usersList(self) -> Any:
        """A new session keeps them, but this stub has a single context."""
        user = self.context.get("user")
        return {"usersList": [{"name": user, "id": "7", "contextId": "2"}] if user else []}

    def _json_users_setAuthenticationCredentials(self, **params: str) -> Any:
        self.context["password"] = dict(parse_qsl(params["authCredentialsConfigParams"]))
        return {"Result": "OK"}

    def _json_users_setCookie(self, **params: str) -> Any:
        self.context["session"] = f"{params['name']}={params['value']}"
        return {"Result": "OK"}

    def _json_users_authenticateAsUser(self, **_: str) -> Any:
        """Always OK, as the real one."""
        context = self.context
        valid = context["password"] == {"username": USERNAME, "password": PASSWORD}
        if context["method"] == "aiAssistedAuthentication":
            self._ai(valid=valid)
            return {"Result": "OK"}
        browser = "browser" in context["method"]
        leftover = self.cookie if browser else None
        login = context["config"].get("loginPageUrl", "/login")
        self._send("GET", login, leftover)
        for url in self.also_visits:
            self._send("GET", url)
        # An entry of the site tree, which is not a request.
        self.messages.append(
            {"requestHeader": f"GET {APP} HTTP/1.1", "responseHeader": "HTTP/1.0 0"}
            | {"responseBody": ""}
        )
        self._send("POST", login, leftover)
        if valid:
            kept = leftover if self.keeps_sessions else None
            session = kept.removeprefix("sid=") if kept else uuid4().hex
            self.sessions.add(session)
            context["session"] = f"sid={session}"
            if browser:
                self.cookie = context["session"]
        elif self.renews_sessions and leftover:
            context["session"] = leftover
        # ZAP looks at the page to poll by itself, whatever it is.
        self._send("GET", context["poll"], context["session"])
        return {"Result": "OK", "responseBody": json.dumps(context["password"])}

    def _json_users_pollAsUser(self, **_: str) -> Any:
        message = self._send("GET", self.context["poll"], self.context["session"])
        success = self.context["text"] in message["responseBody"]
        return message | {"pollSuccessful": str(success).lower()}

    # The AI and the scripts

    def _ai(self, *, valid: bool) -> None:
        if self.model is None:
            return
        self.ai_answers += 1
        if valid and self.model == "good":
            self.scripts["AI Auth - app.lab:8000"] = self.generated
            self.files["AI Auth - app.lab:8000.zst"] = self.generated
            self.context["method"] = "scriptBasedAuthentication"
            self.context["config"] = {"scriptName": "AI Auth - app.lab:8000"}

    def _json_stats_allSitesStats(self, keyPrefix: str) -> Any:
        found = [{APP: [{f"{keyPrefix}.failed": self.ai_answers}]}] if self.ai_answers else []
        return {"allSitesStats": found}

    def _other_core_fileDownload(self, fileName: str) -> Any:
        return self.files[fileName]

    def _other_core_fileUpload(self, fileName: str, fileContents: str) -> Any:
        self.files[fileName] = fileContents
        return {"Uploaded": f"/scripts/{fileName}"}

    def _json_script_load(self, scriptName: str, fileName: str, **_: str) -> Any:
        self.scripts[scriptName] = self.files[fileName.removeprefix("/scripts/")]
        return {"Result": "OK"}

    def _json_script_remove(self, scriptName: str) -> Any:
        del self.scripts[scriptName]
        return {"Result": "OK"}
