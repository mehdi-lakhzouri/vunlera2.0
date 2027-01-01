# ruff: noqa: N802, N803 -- the names and the parameters are those of the ZAP API.
"""The imports of ZAP, as the sources of openapi 59, graphql 0.36 and soap 33 tell.

Like ZAP, it calls everything that it gets, whatever its mode, and widens its context.
"""

import json
import re
from dataclasses import dataclass, field
from typing import Any
from xml.dom import minidom

from tests.support.attack_stub import ApiError

METHODS = ("get", "post", "put", "head", "options", "delete", "patch")
_IN_BRACES = re.compile(r"\{(.*?)\}")


@dataclass
class ImportStub:
    # By address: what the application answers there.
    documents: dict[str, str] = field(default_factory=dict[str, str])
    # Method and address, in the order of the imports.
    sent: list[tuple[str, str]] = field(default_factory=list[tuple[str, str]])
    # The users of the OpenAPI imports.
    imported_as: list[str | None] = field(default_factory=list[str | None])
    # Where the application sends those who ask for a path.
    redirected: dict[str, str] = field(default_factory=dict[str, str])
    introspection: bool = True

    # Given by scan_stub.py and user_stub.py
    files: dict[str, str] = field(default_factory=dict[str, str])
    contexts: dict[str, dict[str, Any]] = field(default_factory=dict[str, dict[str, Any]])

    def _request(self, url: str) -> None:
        raise NotImplementedError

    def _matches(self, patterns: list[str], url: str) -> bool:
        raise NotImplementedError

    def _call(self, method: str, url: str) -> None:
        self.sent.append((method, url))
        self._request(url)
        for path, location in self.redirected.items():
            if url.endswith(path):
                self._request(location)

    def _context_includeRegexs(self, contextName: str) -> Any:
        return {"includeRegexs": json.dumps(self.contexts[contextName]["include"])}

    def _openapi_importFile(self, file: str, contextId: str, userId: str | None = None) -> Any:
        assert contextId == "2"
        document = json.loads(self.files[file.removeprefix("/scripts/")])
        if not document.get("paths"):
            raise ApiError("bad_external_data")
        self.imported_as.append(userId)
        context = list(self.contexts.values())[-1]
        for server in document["servers"]:
            for path, item in document["paths"].items():
                for method in (method for method in METHODS if method in item):
                    template = server["url"] + path
                    bare = re.sub(r"[{}]", "", template)
                    if self._matches(context["exclude"], bare):
                        continue
                    if not self._matches(context["include"], bare):
                        context["include"].append(rf"\Q{bare}\E")
                    values = {
                        parameter["name"]: parameter["schema"]["default"]
                        for parameter in item[method]["parameters"]
                        if parameter["in"] == "path"
                    }
                    url = _IN_BRACES.sub(lambda found, v=values: v[found[1]], template)
                    self._call(method.upper(), url)
        return {"importFile": []}

    def _soap_importFile(self, file: str, maxMessages: str) -> Any:
        """Says nothing of what it cannot read."""
        content = self.files[file.removeprefix("/scripts/")]
        for port in minidom.parseString(content).getElementsByTagName("wsdl:port")[
            : int(maxMessages)
        ]:
            address = port.getElementsByTagName("soap:address")[0].getAttribute("location")
            self._call("POST", address)
        return {"Result": "OK"}

    def _graphql_importUrl(self, endurl: str, maxMessages: str) -> Any:
        self._request(endurl)
        if not self.introspection:
            raise ApiError("illegal_parameter")
        for _ in range(min(3, int(maxMessages))):
            self._call("POST", endurl)
        return {"Result": "OK"}
