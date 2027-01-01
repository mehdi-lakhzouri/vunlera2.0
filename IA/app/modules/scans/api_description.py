"""Reads the description of an API, and keeps what a scan may call. Sends nothing.

ZAP calls everything that a description holds, whatever the scope: see
integrations/zap/api_imports.py. So what ZAP gets is written again from here, with one
server, and only with the operations that are inside the scope.
"""

import json
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from itertools import batched
from typing import Any, cast
from urllib.parse import unquote, urljoin, urlsplit
from xml.dom import minidom
from xml.parsers.expat import ExpatError

import yaml

from app.integrations.zap.address import origin_of
from app.modules.scans.configuration import ScanScope
from app.modules.scans.enums import ApiFormat, ApiOperationLeftOut
from app.modules.scans.perimeter import Perimeter

MAX_BYTES = 5 * 1_048_576
MAX_OPERATIONS = 500
# ZAP cannot stop an import: a cancelled scan waits for the end of one batch.
_BATCH = 25
# An import of ZAP that cannot be cut in batches.
MAX_AT_ONCE = 100

_READS = ("get", "head", "options")
_WRITES = ("post", "put", "patch", "delete")
_SIGNS_OUT = re.compile(r"(log|sign)[-_]?(out|off)", re.IGNORECASE)
# Nothing that a server could read as another path than the one that was checked.
_PLAIN_PATH = re.compile(r"(/[A-Za-z0-9._~!$&'()*+,;=:@{}-]*)*")
_TEMPLATE = re.compile(r"\{([^{}/]+)\}")
# ZAP writes the value of a parameter as it is in the path: `../admin` would leave the scope.
_PLAIN_VALUE = re.compile(r"[A-Za-z0-9._~@:+-]{1,100}")
_HEADER = re.compile(r"[A-Za-z0-9-]{1,100}")
# They belong to ZAP, and to the account that is signed in.
_OWN_HEADERS = {
    *("accept", "authorization", "connection", "content-length", "content-type", "cookie"),
    *("host", "proxy-authorization", "transfer-encoding"),
}
_REFERENCES = ("$ref", "$dynamicRef")
# Addresses that a reader of the description may open.
_OUTSIDE = {"$id", "$schema", "externalValue"}

_WSDL = "http://schemas.xmlsoap.org/wsdl/"
_SOAP = {"http://schemas.xmlsoap.org/wsdl/soap/", "http://schemas.xmlsoap.org/wsdl/soap12/"}

type _Object = dict[str, Any]


class DescriptionError(Exception):
    """Why a description cannot be used. The message is for the user."""


@dataclass(frozen=True, slots=True)
class Operation:
    method: str
    # Its path, or its name for SOAP.
    name: str
    # None: it is called.
    left_out: ApiOperationLeftOut | None = None


@dataclass(slots=True)
class Selection:
    """What ZAP gets, in one or more parts."""

    operations: list[Operation] = field(default_factory=list[Operation])
    parts: list[str] = field(default_factory=list[str])

    @property
    def kept(self) -> int:
        return sum(operation.left_out is None for operation in self.operations)


def read(api_format: ApiFormat, content: str) -> str:
    """The same description, in the only form that `select` takes: JSON, or XML for SOAP."""
    content = content.removeprefix("\ufeff")
    if len(content.encode(errors="replace")) > MAX_BYTES:
        raise DescriptionError("is larger than 5 MB")
    try:
        if api_format is ApiFormat.SOAP:
            _wsdl(content)
            return content
        document = _clean(_openapi(content))
        found = json.dumps(
            document, ensure_ascii=False, allow_nan=False, separators=(",", ":"), default=str
        )
        # Half a character cannot be stored.
        found.encode()
        return found
    except RecursionError:
        raise DescriptionError("is nested too deeply") from None
    except (ValueError, TypeError):
        raise DescriptionError("holds a value that cannot be read") from None


def title_of(api_format: ApiFormat, content: str) -> str | None:
    if api_format is ApiFormat.SOAP:
        found = _root(_wsdl(content)).getAttribute("name")
    else:
        found = _object(json.loads(content).get("info")).get("title")
    return found.strip()[:200] or None if isinstance(found, str) else None


def select(
    api_format: ApiFormat, content: str, scope: ScanScope, *, allow_writes: bool
) -> Selection:
    """Of what `read` returned."""
    try:
        if api_format is ApiFormat.SOAP:
            return _select_soap(_wsdl(content), scope, allow_writes=allow_writes)
        return _OpenApi(json.loads(content), scope, allow_writes=allow_writes).select()
    except RecursionError:
        raise DescriptionError("is nested too deeply") from None
    except (ValueError, TypeError):
        raise DescriptionError("holds an address that cannot be read") from None


def _server(candidates: Iterable[str], scope: ScanScope) -> str:
    """One address for everything: the first one inside the scope, otherwise the target with
    the path of the first one.
    """
    perimeter, home = Perimeter(scope), origin_of(scope.base_url) or ""
    found = [urljoin(f"{home}/", candidate) for candidate in candidates] or [home]
    inside = next((url for url in found if perimeter.allows_origin(url)), None)
    path = urlsplit(inside or found[0]).path.rstrip("/")
    return f"{(inside and origin_of(inside)) or home}{path}"


def _is_plain(path: str) -> bool:
    return bool(
        _PLAIN_PATH.fullmatch(path)
        and "//" not in path
        and not {".", ".."}.intersection(path.split("/"))
    )


def _place(path: str) -> ApiOperationLeftOut | None:
    """What is wrong with the path itself."""
    if not _is_plain(path):
        return ApiOperationLeftOut.UNREADABLE
    return ApiOperationLeftOut.SIGNS_OUT if _SIGNS_OUT.search(path) else None


# OpenAPI


def _object(value: object) -> _Object:
    return cast("_Object", value) if isinstance(value, dict) else {}


def _list(value: object) -> list[object]:
    return cast("list[object]", value) if isinstance(value, list) else []


def _openapi(content: str) -> _Object:
    try:
        document: object = json.loads(content)
    except ValueError:
        document = _yaml(content)
    found = _object(document)
    version = str(found.get("openapi") or found.get("swagger") or "")
    if not version.startswith("3.") and version != "2.0":
        raise DescriptionError("is not an OpenAPI 3 or Swagger 2.0 description")
    if not _object(found.get("paths")):
        raise DescriptionError("describes no operation")
    return found | {"openapi" if "openapi" in found else "swagger": version}


def _yaml(content: str) -> object:
    try:
        # A few lines of them can describe gigabytes.
        for event in cast("Iterator[object]", yaml.parse(content, Loader=yaml.CSafeLoader)):
            if isinstance(event, yaml.AliasEvent):
                raise DescriptionError("uses YAML aliases: convert it to JSON")
        return yaml.load(content, Loader=yaml.CSafeLoader)
    except (yaml.YAMLError, ValueError):
        raise DescriptionError("is not JSON or YAML") from None


def _clean(node: object) -> Any:
    """Without what would make ZAP open another address."""
    if isinstance(node, list):
        return [_clean(item) for item in cast("list[object]", node)]
    if not isinstance(node, dict):
        return node
    content = cast("dict[object, object]", node)
    for name in _REFERENCES:
        if isinstance(target := content.get(name), str) and not target.startswith("#"):
            raise DescriptionError("refers to other files: bundle it into a single one")
    return {
        str(key): _clean(value)
        for key, value in content.items()
        if not (key in _OUTSIDE and isinstance(value, str))
        # Of a discriminator. Its values may be addresses too.
        and not (key == "mapping" and "propertyName" in content)
    }


def _references(node: object) -> Iterator[str]:
    if isinstance(node, list):
        for item in cast("list[object]", node):
            yield from _references(item)
    elif isinstance(node, dict):
        for key, value in cast("_Object", node).items():
            if key in _REFERENCES and isinstance(value, str):
                yield value
            else:
                yield from _references(value)


class _OpenApi:
    def __init__(self, document: _Object, scope: ScanScope, *, allow_writes: bool) -> None:
        self._document = document
        self._perimeter = Perimeter(scope)
        self._allow_writes = allow_writes
        self._is_v2 = "swagger" in document
        self._server = _server(self._servers(), scope)
        # What each shared definition refers to, once it was looked at.
        self._links: dict[tuple[str, ...], set[tuple[str, ...]] | None] = {}

    def _servers(self) -> Iterator[str]:
        document = self._document
        if self._is_v2:
            path, host = str(document.get("basePath") or "/"), document.get("host")
            schemes = _list(document.get("schemes")) or ["http", "https"]
            yield from [f"{scheme}://{host}{path}" for scheme in schemes] if host else [path]
            return
        for server in _list(document.get("servers")):
            url = str(_object(server).get("url") or "/")
            for name, variable in _object(_object(server).get("variables")).items():
                url = url.replace(f"{{{name}}}", str(_object(variable).get("default", "")))
            yield url

    def select(self) -> Selection:
        selection, kept = Selection(), list[tuple[str, str, _Object]]()
        for path, item in _object(self._document.get("paths")).items():
            described = _object(self._resolve(item))
            for method in (*_READS, *_WRITES):
                if path.startswith("x-") or method not in described:
                    continue
                operation = _object(described[method])
                parameters = self._parameters(described, operation)
                values = self._values(path, parameters)
                rebuilt = self._rebuilt(operation, parameters, values)
                left_out = self._judge(path, method, rebuilt, values)
                if left_out is None and len(kept) == MAX_OPERATIONS:
                    left_out = ApiOperationLeftOut.TOO_MANY
                selection.operations.append(Operation(method.upper(), path, left_out))
                if left_out is None:
                    kept.append((path, method, rebuilt))
        selection.parts = [self._part(part) for part in batched(kept, _BATCH, strict=False)]
        return selection

    def _judge(
        self, path: str, method: str, rebuilt: _Object, values: dict[str, str]
    ) -> ApiOperationLeftOut | None:
        address = f"{self._server}{path}"
        if problem := _place(urlsplit(self._server).path + path):
            return problem
        called = _TEMPLATE.sub(lambda found: values[found[1]], address)
        # ZAP adds to its context what is not in there without the braces.
        if not all(map(self._perimeter.holds, (called, re.sub(r"[{}]", "", address)))):
            return ApiOperationLeftOut.OUT_OF_SCOPE
        if method in _WRITES and not self._allow_writes:
            return ApiOperationLeftOut.WRITES
        return ApiOperationLeftOut.UNREADABLE if self._needed(rebuilt) is None else None

    # What an operation refers to

    def _find(self, reference: str) -> tuple[tuple[str, ...], Any] | None:
        """A shared definition, and where it is. None: this is not a place for one."""
        names = [
            unquote(name).replace("~1", "/").replace("~0", "~")
            for name in reference.removeprefix("#/").split("/")
        ]
        place = tuple(names[:2] if self._is_v2 else names[:3])
        known = {"definitions", "parameters", "responses"} if self._is_v2 else {"components"}
        if place[0] not in known or len(place) != (2 if self._is_v2 else 3):
            return None
        found: Any = self._document
        for name in place:
            found = _object(found).get(name)
        return None if found is None else (place, found)

    def _resolve(self, node: object) -> object:
        for _ in range(10):
            reference = _object(node).get("$ref")
            if not isinstance(reference, str):
                return node
            found = self._find(reference)
            node = found and found[1]
        return None

    def _needed(self, node: object) -> set[tuple[str, ...]] | None:
        """The shared definitions behind this, whole. None: one of them cannot be found."""
        needed, waiting = set[tuple[str, ...]](), self._linked(node)
        if waiting is None:
            return None
        waiting = set(waiting)
        while waiting:
            place = waiting.pop()
            needed.add(place)
            if place not in self._links:
                content: Any = self._document
                for name in place:
                    content = content[name]
                self._links[place] = self._linked(content)
            linked = self._links[place]
            if linked is None:
                return None
            waiting |= linked - needed
        return needed

    def _linked(self, node: object) -> set[tuple[str, ...]] | None:
        found = [self._find(reference) for reference in _references(node)]
        places = {target[0] for target in found if target}
        return None if None in found else places

    # What ZAP gets

    def _parameters(self, *levels: _Object) -> list[_Object]:
        """Of a path, then of its operation, which may replace them."""
        found: dict[tuple[str, str], _Object] = {}
        for level in levels:
            for item in _list(level.get("parameters")):
                parameter = _object(self._resolve(item))
                name, where = parameter.get("name"), parameter.get("in")
                if isinstance(name, str) and isinstance(where, str):
                    found[name, where] = parameter
        return list(found.values())

    def _values(self, path: str, parameters: list[_Object]) -> dict[str, str]:
        declared = {item["name"]: item for item in parameters if item["in"] == "path"}
        return {name: self._value(declared.get(name, {})) for name in _TEMPLATE.findall(path)}

    def _value(self, parameter: _Object) -> str:
        """An example of the description when it is harmless."""
        schema = _object(self._resolve(parameter.get("schema"))) or parameter
        examples = [
            _object(self._resolve(example)).get("value")
            for example in _object(parameter.get("examples")).values()
        ]
        for value in (
            schema.get("default"),
            *_list(schema.get("enum"))[:1],
            parameter.get("example"),
            *examples,
            schema.get("example"),
        ):
            text = json.dumps(value) if isinstance(value, bool) else str(value)
            if (
                isinstance(value, (str, int, float))
                and _PLAIN_VALUE.fullmatch(text)
                and text not in {".", ".."}
            ):
                return text
        return "true" if schema.get("type") == "boolean" else "1"

    def _fixed(self, name: str, where: str, value: str) -> _Object:
        kind = {"type": "string", "default": value}
        parameter: _Object = {"name": name, "in": where, "required": True}
        return parameter | (kind if self._is_v2 else {"schema": kind})

    def _rebuilt(
        self, operation: _Object, parameters: list[_Object], values: dict[str, str]
    ) -> _Object:
        """Only what makes a request."""
        kept = [self._fixed(name, "path", value) for name, value in values.items()]
        for parameter in parameters:
            name, where = parameter["name"], parameter["in"]
            if where == "header":
                if _HEADER.fullmatch(name) and name.lower() not in _OWN_HEADERS:
                    kept.append(self._fixed(name, where, self._value(parameter)))
            elif where not in {"path", "cookie"}:
                kept.append(parameter)
        rebuilt: _Object = {"parameters": kept, "responses": self._responses(operation)}
        for name in ("requestBody", "consumes", "produces"):
            if name in operation:
                rebuilt[name] = operation[name]
        return rebuilt

    def _responses(self, operation: _Object) -> _Object:
        """ZAP only reads their types, for the header Accept."""
        types: _Object = {}
        for response in _object(operation.get("responses")).values():
            content = _object(_object(self._resolve(response)).get("content"))
            types |= {name: {} for name in content}
        return {"default": {"description": "", **({"content": types} if types else {})}}

    def _part(self, operations: Iterable[tuple[str, str, _Object]]) -> str:
        paths: dict[str, _Object] = {}
        part: _Object = {"info": {"title": "API", "version": "1"}, "paths": paths}
        needed = set[tuple[str, ...]]()
        for path, method, operation in operations:
            paths.setdefault(path, {})[method] = operation
            needed |= self._needed(operation) or set()
        version = "swagger" if self._is_v2 else "openapi"
        part[version] = self._document[version]
        if self._is_v2:
            scheme, _, rest = self._server.partition("://")
            host, _, base = rest.partition("/")
            part |= {"schemes": [scheme], "host": host, "basePath": f"/{base}"}
            part |= {
                name: self._document[name]
                for name in ("consumes", "produces")
                if name in self._document
            }
        else:
            part["servers"] = [{"url": self._server}]
        for place in sorted(needed):
            source: Any = self._document
            copy = part
            for name in place[:-1]:
                source, copy = source[name], copy.setdefault(name, {})
            copy[place[-1]] = source[place[-1]]
        return json.dumps(part, ensure_ascii=False)


# SOAP


def _wsdl(content: str) -> minidom.Document:
    if "<!DOCTYPE" in content or "<!ENTITY" in content:
        # They can open files, and grow without end.
        raise DescriptionError("holds a DOCTYPE, which is refused")
    try:
        # Safe without any DOCTYPE.
        document = minidom.parseString(content.strip())  # noqa: S318
    except (ExpatError, ValueError):
        raise DescriptionError("is not XML") from None
    root = _root(document)
    if (root.namespaceURI, root.localName) != (_WSDL, "definitions"):
        raise DescriptionError("is not a WSDL 1.1 description")
    for name in ("import", "include", "redefine"):
        for element in document.getElementsByTagNameNS("*", name):
            if element.hasAttribute("location") or element.hasAttribute("schemaLocation"):
                raise DescriptionError("refers to other files: bundle it into a single one")
    if not any(_children(binding, "operation") for binding in _of(document, "binding")):
        raise DescriptionError("describes no operation")
    return document


def _root(document: minidom.Document) -> minidom.Element:
    return cast("minidom.Element", document.documentElement)


def _of(document: minidom.Document, name: str) -> list[minidom.Element]:
    return list(document.getElementsByTagNameNS(_WSDL, name))


def _children(element: minidom.Element, name: str) -> list[minidom.Element]:
    return [
        child
        for child in element.childNodes
        if isinstance(child, minidom.Element) and child.localName == name
    ]


def _select_soap(document: minidom.Document, scope: ScanScope, *, allow_writes: bool) -> Selection:
    perimeter, selection, kept = Perimeter(scope), Selection(), 0
    bindings = {binding.getAttribute("name"): binding for binding in _of(document, "binding")}
    for port in _of(document, "port"):
        address = next((a for a in _children(port, "address") if a.namespaceURI in _SOAP), None)
        binding = bindings.get(port.getAttribute("binding").rpartition(":")[2])
        called = address is not None and binding is not None
        if address is not None and binding is not None:
            url = _server([address.getAttribute("location")], scope)
            problem = _place(urlsplit(url).path)
            if problem is None and not perimeter.holds(url):
                problem = ApiOperationLeftOut.OUT_OF_SCOPE
            if problem is None and not allow_writes:
                problem = ApiOperationLeftOut.WRITES
            address.setAttribute("location", url)
            for operation in _children(binding, "operation"):
                left_out = problem
                if left_out is None and kept == MAX_AT_ONCE:
                    left_out = ApiOperationLeftOut.TOO_MANY
                kept += left_out is None
                name = operation.getAttribute("name")
                selection.operations.append(Operation("POST", name, left_out))
            called = problem is None
        if not called and port.parentNode is not None:
            port.parentNode.removeChild(port)
    if kept:
        selection.parts = [document.toxml()]
    return selection
