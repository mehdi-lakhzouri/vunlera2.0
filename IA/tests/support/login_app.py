"""An application with several ways to sign in, and a model that knows how to use it.

For the tests with a real ZAP: see "Authentication lab" in the README. It only needs the
standard library, so it runs in a plain Python container.

    python login_app.py 8000
"""

import base64
import hashlib
import json
import sys
import uuid
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlsplit

USERNAME = "alice"
PASSWORD = "lab-Passw0rd!"
# Open from the start, for a session that a person pastes.
SESSION = "s3ss10n-of-alice"
TOKEN = "t0k3n-of-alice"
# Only visible once signed in.
PROOF = f"Signed in as {USERNAME}"

_LOGIN = """<html><head><title>Sign in</title></head><body><h1>Sign in</h1>
<form method="post" action="/login">
<label for="user">Username</label><input id="user" name="username" type="text">
<label for="pass">Password</label><input id="pass" name="password" type="password">
<button id="go" type="submit">Sign in</button></form></body></html>"""

# The user name first, then the password: two steps, as many identity providers do.
_STEPS = """<html><head><title>Two steps</title></head><body><h1>Welcome</h1>
<form method="post" action="/login">
<div id="one"><label for="who">Account</label><input id="who" name="username" type="text">
<button id="next" type="button">Continue</button></div>
<div id="two" style="display:none"><label for="pw">Password</label>
<input id="pw" name="password" type="password"><button id="go" type="submit">Enter</button></div>
</form><script>document.getElementById('next').onclick=function(){
document.getElementById('one').style.display='none';
document.getElementById('two').style.display='block';}</script></body></html>"""

_SPA = """<html><head><title>Single page</title></head><body>
<img src="http://cdn.invalid/logo.png"><h1>Sign in</h1>
<input id="user" name="username" type="text"><input id="pass" name="password" type="password">
<button id="go">Sign in</button><p id="out"></p><script>
document.getElementById('go').onclick=async function(){
const r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},
body:JSON.stringify({username:user.value,password:pass.value})});
if(!r.ok){out.textContent='Wrong credentials';return}
const t=(await r.json()).token;localStorage.setItem('token',t);
const me=await fetch('/api/me',{headers:{authorization:'Bearer '+t}});
out.textContent=(await me.json()).message;}</script></body></html>"""


def _valid(username: Any, password: Any) -> bool:
    return (username, password) == (USERNAME, PASSWORD)


def _digest_valid(authorization: str, method: str) -> bool:
    """The digest of RFC 7616, with MD5 as ZAP does it."""

    def md5(text: str) -> str:
        return hashlib.md5(text.encode(), usedforsecurity=False).hexdigest()

    sent = {
        name: value.strip('"')
        for name, _, value in (
            part.strip().partition("=") for part in authorization.partition(" ")[2].split(",")
        )
    }
    if not authorization.startswith("Digest ") or sent.get("username") != USERNAME:
        return False
    secret = md5(f"{USERNAME}:lab:{PASSWORD}")
    middle = f"{sent.get('nonce')}:{sent.get('nc')}:{sent.get('cnonce')}:{sent.get('qop')}"
    return sent.get("response") == md5(f"{secret}:{middle}:{md5(f'{method}:{sent.get("uri")}')}")


def _model_answer(turn: dict[str, Any]) -> dict[str, Any]:
    """What a good model would answer to the AI assisted authentication of ZAP."""
    fields = {element["id"]: element for element in turn["inputElements"]}

    def act(kind: str, selector: str, value: str | None = None) -> dict[str, Any]:
        return {"type": kind, "selectors": [f"#{selector}"], "value": value}

    answer: dict[str, Any] = {"state": "IN_PROGRESS", "reasoning": "Next step.", "actions": []}
    if PROOF in turn["visibleText"]:
        return answer | {
            "state": "SUCCESS",
            "successIndicator": {"type": "URL_PATTERN", "value": "/account"},
        }
    if "who" in fields:
        answer["actions"] = [act("SEND_KEYS", "who", "{{username}}"), act("CLICK", "next")]
    elif "pw" in fields:
        answer["actions"] = [act("SEND_KEYS", "pw", "{{password}}"), act("CLICK", "go")]
    else:
        answer |= {"state": "FAILURE", "reasoning": "Nothing to fill in."}
    return answer


class LoginApp(BaseHTTPRequestHandler):
    # What the model received, to prove that it never saw the credentials.
    prompts: list[str] = []  # noqa: RUF012
    sessions: set[str] = {SESSION}  # noqa: RUF012

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002, ARG002
        print(self.command, self.path, args[1] if len(args) > 1 else "", flush=True)

    def _send(self, body: Any, status: int = 200, /, **headers: str) -> None:
        is_text = isinstance(body, str)
        payload = (body if is_text else json.dumps(body)).encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html" if is_text else "application/json")
        self.send_header("Content-Length", str(len(payload)))
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(payload)

    def _authorization(self) -> str:
        return self.headers.get("Authorization", "")

    def do_GET(self) -> None:  # noqa: PLR0912
        path = urlsplit(self.path).path
        cookies = SimpleCookie(self.headers.get("Cookie", ""))
        session = cookies["sid"].value if "sid" in cookies else ""
        signed_in = session in self.sessions
        # Renewed on every page, login page included: many applications do it.
        renewed: dict[str, str] = {"Set_Cookie": f"sid={session}; Path=/"} if signed_in else {}
        basic = "Basic " + base64.b64encode(f"{USERNAME}:{PASSWORD}".encode()).decode()
        if path == "/account":
            if signed_in:
                self._send(
                    f"<html><body><h1>{PROOF}</h1><a href='/logout'>Log out</a></body>", **renewed
                )
            else:
                self._send("", 302, Location="/login")
        elif path == "/logout":
            self.sessions.discard(session)
            self._send("", 302, Location="/login")
        elif path == "/basic":
            if self._authorization() == basic:
                self._send(f"<html><body><h1>{PROOF}</h1></body></html>")
            else:
                self._send("Denied", 401, WWW_Authenticate='Basic realm="lab"')
        elif path == "/digest":
            if _digest_valid(self._authorization(), "GET"):
                self._send(f"<html><body><h1>{PROOF}</h1></body></html>")
            else:
                challenge = f'Digest realm="lab", qop="auth", nonce="{uuid.uuid4().hex}"'
                self._send("Denied", 401, WWW_Authenticate=challenge)
        elif path == "/api/me":
            if self._authorization() == f"Bearer {TOKEN}":
                self._send({"message": PROOF})
            else:
                self._send({"message": "Unknown"}, 401)
        elif path == "/away":
            self._send("", 302, Location="http://outside.lab:8000/login")
        elif path == "/public":
            self._send(f"<html><body>{PROOF}</body></html>")
        elif path == "/prompts":
            self._send(self.prompts)
        else:
            self._send(
                {"/two-steps": _STEPS, "/spa": _SPA}.get(path, _LOGIN),
                **renewed,
            )

    def do_POST(self) -> None:
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()
        if self.path == "/login":
            form = {name: values[0] for name, values in parse_qs(body).items()}
            if _valid(form.get("username"), form.get("password")):
                session = uuid.uuid4().hex
                self.sessions.add(session)
                self._send("", 302, Location="/account", Set_Cookie=f"sid={session}; Path=/")
            else:
                self._send(f"<p>Wrong credentials</p>{_LOGIN}")
        elif self.path == "/api/login":
            sent = json.loads(body)
            if _valid(sent.get("username"), sent.get("password")):
                self._send({"token": TOKEN})
            else:
                self._send({"error": "Wrong credentials"}, 401)
        elif self.path.endswith("/chat/completions"):
            self.prompts.append(body)
            turn = json.loads(json.loads(body)["messages"][-1]["content"])
            message = {"role": "assistant", "content": json.dumps(_model_answer(turn))}
            self._send(
                {
                    "id": "lab",
                    "object": "chat.completion",
                    "created": 0,
                    "model": "lab",
                    "choices": [{"index": 0, "message": message, "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
                }
            )
        else:
            self._send("Not found", 404)


if __name__ == "__main__":
    # Every interface: it only runs in the isolated network of the lab.
    ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), LoginApp).serve_forever()
