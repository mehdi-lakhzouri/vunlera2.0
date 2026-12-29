"""The sites that publish the knowledge, without a network."""

import io
import json
import re
import zipfile
from zlib import crc32

import httpx

COMMIT = "b" * 40

SQL_GUIDE = """# SQL Injection Prevention Cheat Sheet

## Introduction

This cheat sheet helps you to prevent SQL injection flaws in the queries of your application.

## Primary Defenses

### Defense Option 1: Prepared Statements

Use prepared statements with parameterized queries, so that the database never takes data for code.

```java
String query = "SELECT account FROM users WHERE name = ?";

PreparedStatement statement = connection.prepareStatement(query);
```

## References

- [CWE-89](https://cwe.mitre.org/data/definitions/89.html) is where this section has a long line.
"""
HEADERS_GUIDE = """# HTTP Security Response Headers Cheat Sheet

## Security Headers

### X-Frame-Options

The X-Frame-Options header tells the browser whether a page can be shown in a frame of another site.
"""
OLD_GUIDE = """# DEPRECATED: Old Cheat Sheet

This one was replaced by another document that says the same things with better words.
"""
INJECTION = """# A05:2025 Injection ![icon](../assets/icon.png)

## Background

Injection moves down two places in this ranking, and still concerns most of the applications tested.

## Description

An application is vulnerable when hostile data is sent to an interpreter as part of a query.

## How to prevent

Keep the data separate from the commands and the queries, with a safe API or parameters.

## List of Mapped CWEs

* [CWE-74 Injection](https://cwe.mitre.org/data/definitions/74.html) and many others in this list
* [CWE-89 SQL Injection](https://cwe.mitre.org/data/definitions/89.html) and many others here
"""
FORGERY = """# API7:2023 Server Side Request Forgery

## Is the API Vulnerable?

It is, when it fetches a remote resource without checking the address that the user supplied.

## How To Prevent

Isolate the mechanism that fetches the resources in your network, and use a list of addresses.

## References

- [CWE-918: Server-Side Request Forgery](https://cwe.mitre.org/data/definitions/918.html)
"""


def weakness(number: int, name: str, about: str, parent: int | None = None, fix: str = "") -> str:
    related = f'<Related_Weakness Nature="ChildOf" CWE_ID="{parent}"/>' if parent else ""
    mitigation = (
        f"<Mitigation><Phase>Implementation</Phase><Description>{fix}</Description></Mitigation>"
        if fix
        else ""
    )
    return (
        f'<Weakness ID="{number}" Name="{name}" Status="Stable">'
        f"<Description>{about}</Description>"
        f"<Related_Weaknesses>{related}</Related_Weaknesses>"
        f"<Potential_Mitigations>{mitigation}</Potential_Mitigations></Weakness>"
    )


WEAKNESSES = (
    weakness(
        89,
        "SQL Injection",
        "The product builds a SQL command with data of the user, without neutralizing it.",
        74,
        "Use an API that keeps the data and the commands apart, such as prepared statements.",
    ),
    weakness(
        943,
        "Data Query Logic",
        "The product generates a query for a data store, and does not neutralize its elements.",
        74,
    ),
    weakness(
        1021,
        "Rendered UI Layers",
        "The web application does not restrict the frames that belong to another application.",
    ),
)


class KnowledgeStub:
    def __init__(self) -> None:
        self.guides = {
            "SQL_Injection_Prevention_Cheat_Sheet.md": SQL_GUIDE,
            "HTTP_Headers_Cheat_Sheet.md": HEADERS_GUIDE,
            "Old_Cheat_Sheet.md": OLD_GUIDE,
        }
        self.commit = COMMIT
        self.weaknesses = WEAKNESSES
        self.prologue = '<?xml version="1.0"?>'
        # Part of an address to the status that it answers.
        self.faults: dict[str, int] = {}
        self.requests: list[httpx.Request] = []

    def _folders(self) -> dict[str, dict[str, str]]:
        return {
            "OWASP/CheatSheetSeries/cheatsheets": self.guides,
            "OWASP/Top10/2025/docs/en": {"A05_2025-Injection.md": INJECTION, "index.md": "# No"},
            "OWASP/API-Security/editions/2023/en": {"0xa7-server-side.md": FORGERY},
        }

    def catalog(self) -> bytes:
        text = (
            f'{self.prologue}<Weakness_Catalog xmlns="http://cwe.mitre.org/cwe-7" Version="5.1">'
            f"<Weaknesses>{''.join(self.weaknesses)}</Weaknesses></Weakness_Catalog>"
        )
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as files:
            files.writestr("cwec.xml", text)
        return archive.getvalue()

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        for part, status in self.faults.items():
            if part in url:
                return httpx.Response(status, headers={"Location": "http://127.0.0.1/"})
        if url == "https://cwe.mitre.org/data/xml/cwec_latest.xml.zip":
            return httpx.Response(200, content=self.catalog())
        if request.url.host == "api.github.com":
            if request.url.path.endswith("/commits"):
                return httpx.Response(200, json=[{"sha": self.commit}])
            repository, path = url.removeprefix("https://api.github.com/repos/").split(
                f"/git/trees/{self.commit}:"
            )
            tree = [{"path": name} for name in self._folders()[f"{repository}/{path}"]]
            return httpx.Response(200, content=json.dumps({"tree": tree, "truncated": False}))
        if request.url.host == "raw.githubusercontent.com":
            path, _, name = request.url.path.strip("/").rpartition("/")
            return httpx.Response(
                200, text=self._folders()[path.replace(f"/{self.commit}", "")][name]
            )
        raise AssertionError(f"Nobody should ask for {url}")

    def client(self, name: str) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            headers={"User-Agent": name}, transport=httpx.MockTransport(self.answer)
        )


_DIMENSIONS = 256
_COMMON = frozenset({"and", "for", "from", "how", "that", "the", "this", "with", "your"})


def meaning(text: str) -> list[float]:
    """Two texts that share their words are close: enough to know what a search finds."""
    vector = [0.0] * _DIMENSIONS
    for word in re.findall(r"[a-z]{3,}", text.lower()):
        if word not in _COMMON:
            vector[crc32(word.rstrip("s").encode()) % _DIMENSIONS] += 1
    return vector if any(vector) else [1.0] * _DIMENSIONS
