"""Hides secrets and e-mail addresses before a text leaves for a provider.

Hosts, URLs and IP addresses stay: a security analysis needs them.
"""

import re

from app.core.redaction import REDACTED, redact_text

_RULES: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S
    ),
    # JSON Web Tokens
    re.compile(r"\beyJ[\w-]+\.[\w-]+\.[\w-]*"),
    # OpenAI and Anthropic, GitHub, Slack, Google, xAI, AWS
    re.compile(
        r"\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|xox[abeprs]-[\w-]{10,}"
        r"|AIza[\w-]{30,}|xai-\w{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b"
    ),
    re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b"),
)
# The value of a header or of a JSON field, up to its end.
_NAMED = re.compile(
    r"(\b(?:set-cookie|cookie|authorization|x-api-key)\s*:\s*)[^\r\n]+"
    r"|(\"(?:password|passwd|secret|client_secret|api_?key|access_token|refresh_token)\""
    r"\s*:\s*\")(?:[^\"\\]|\\.)*",
    re.I,
)


def redact_prompt(text: str) -> str:
    text = _NAMED.sub(lambda m: f"{m[1] or m[2]}{REDACTED}", text)
    for rule in _RULES:
        text = rule.sub(REDACTED, text)
    return redact_text(text)
