"""What a scan may call of an API: nobody sends anything here."""

import json
import re

import pytest

from app.modules.scans.api_description import (
    MAX_AT_ONCE,
    MAX_BYTES,
    MAX_OPERATIONS,
    DescriptionError,
    read,
    select,
    title_of,
)
from app.modules.scans.configuration import ScanScope
from app.modules.scans.enums import ApiFormat

HOME = "http://app.lab:3000"
SCOPE = ScanScope(
    revision=1,
    base_url=f"{HOME}/",
    allowed_origins=[HOME],
    include_paths=["/"],
    exclude_paths=["/api/admin"],
)
OPENAPI, SOAP = ApiFormat.OPENAPI, ApiFormat.SOAP


def openapi(paths, **fields):
    return json.dumps({"openapi": "3.0.3", "info": {"title": "Shop"}, "paths": paths} | fields)


def chosen(content, *, writes=False, scope=SCOPE, kind=OPENAPI):
    return select(kind, read(kind, content), scope, allow_writes=writes)


def left_out(selection):
    return {f"{o.method} {o.name}": o.left_out for o in selection.operations}


def sent(selection):
    """The only thing that ZAP gets."""
    (part,) = selection.parts
    return json.loads(part)


def parameter(where, name, **schema):
    return {"in": where, "name": name, "schema": {"type": "string"} | schema}


def test_only_reads_are_called_unless_writes_are_allowed():
    content = openapi(
        {"/items": {"get": {}, "post": {}, "delete": {}, "trace": {}}, "x-more": {"get": {}}}
    )
    found = chosen(content)
    assert left_out(found) == {
        "GET /items": None,
        "POST /items": "WRITES",
        "DELETE /items": "WRITES",
    }
    assert (found.kept, list(sent(found)["paths"]["/items"])) == (1, ["get"])
    allowed = chosen(content, writes=True)
    assert set(left_out(allowed).values()) == {None}
    assert set(sent(allowed)["paths"]["/items"]) == {"get", "post", "delete"}


@pytest.mark.parametrize(
    ("servers", "expected"),
    [
        ([], HOME),
        ([{"url": "/v1/"}], f"{HOME}/v1"),
        ([{"url": "https://prod.example.com/v1"}], f"{HOME}/v1"),
        ([{"url": "//prod.example.com/v1"}], f"{HOME}/v1"),
        ([{"url": "https://prod.example.com/a"}, {"url": f"{HOME}/b"}], f"{HOME}/b"),
        ([{"url": "{base}/v2", "variables": {"base": {"default": HOME}}}], f"{HOME}/v2"),
        ([{"url": "http://user:pass@app.lab:3000/v1"}], f"{HOME}/v1"),
    ],
)
def test_every_request_goes_to_the_target(servers, expected):
    elsewhere = [{"url": "https://elsewhere.example.com"}]
    content = openapi(
        {"/items": {"servers": elsewhere, "get": {"servers": elsewhere}}}, servers=servers
    )
    document = sent(chosen(content))
    assert document["servers"] == [{"url": expected}]
    assert "elsewhere" not in json.dumps(document)
    assert "prod.example" not in json.dumps(document)


def test_a_swagger_2_description_is_taken_too():
    content = json.dumps(
        {
            "swagger": "2.0",
            "host": "prod.example.com",
            "basePath": "/api",
            "schemes": ["https"],
            "paths": {
                "/items/{id}": {"parameters": [{"$ref": "#/parameters/Id"}], "get": {}},
                "/admin/users": {"get": {}},
            },
            "parameters": {"Id": {"in": "path", "name": "id", "type": "string", "default": "a b"}},
        }
    )
    found = chosen(content)
    assert left_out(found) == {"GET /items/{id}": None, "GET /admin/users": "OUT_OF_SCOPE"}
    document = sent(found)
    place = {name: document[name] for name in ("schemes", "host", "basePath")}
    assert place == {"schemes": ["http"], "host": "app.lab:3000", "basePath": "/api"}
    (only,) = document["paths"]["/items/{id}"]["get"]["parameters"]
    assert only == {"name": "id", "in": "path", "required": True, "type": "string", "default": "1"}


@pytest.mark.parametrize(
    ("path", "reason"),
    [
        ("/api/admin", "OUT_OF_SCOPE"),
        ("/api/admin/{id}", "OUT_OF_SCOPE"),
        # The value of its parameter brings it there.
        ("/api/{area}/users", "OUT_OF_SCOPE"),
        ("/api/administrators", None),
        ("/api/x/../admin", "UNREADABLE"),
        ("/api/%61dmin", "UNREADABLE"),
        ("/api//admin", "UNREADABLE"),
        ("/api\\admin", "UNREADABLE"),
        ("/items?to=1", "UNREADABLE"),
        ("/items#part", "UNREADABLE"),
        ("items", "UNREADABLE"),
        ("@elsewhere.example.com/", "UNREADABLE"),
        ("/auth/logout", "SIGNS_OUT"),
        ("/auth/sign-out", "SIGNS_OUT"),
    ],
)
def test_what_is_out_of_the_scope_is_left_out(path, reason):
    area = [parameter("path", "area", default="admin")]
    found = chosen(openapi({path: {"get": {"parameters": area}}, "/fine": {"get": {}}}))
    assert left_out(found) == {f"GET {path}": reason, "GET /fine": None}
    assert (path in sent(found)["paths"]) is (reason is None)


def test_only_the_included_paths_are_called():
    scope = SCOPE.model_copy(update={"include_paths": ["/api"]})
    found = chosen(openapi({"/api/items": {"get": {}}, "/apiary": {"get": {}}}), scope=scope)
    assert left_out(found) == {"GET /api/items": None, "GET /apiary": "OUT_OF_SCOPE"}


@pytest.mark.parametrize(
    ("described", "value"),
    [
        ({"schema": {"type": "string", "default": "blue"}}, "blue"),
        ({"schema": {"enum": ["red", "blue"]}}, "red"),
        ({"schema": {"type": "integer"}, "example": 42}, "42"),
        ({"schema": {}, "examples": {"one": {"value": "first"}}}, "first"),
        ({"schema": {"$ref": "#/components/schemas/Color"}}, "green"),
        ({"schema": {"type": "boolean"}}, "true"),
        ({"schema": {"type": "string"}}, "1"),
        # They would lead somewhere else.
        ({"schema": {"default": "../api/admin"}}, "1"),
        ({"schema": {"default": ".."}}, "1"),
        ({"schema": {"default": "a/b"}}, "1"),
        ({"schema": {"default": "%2e%2e"}}, "1"),
        ({"schema": {"default": "x?y#z"}}, "1"),
        ({"schema": {"default": {"an": "object"}}}, "1"),
        ({}, "1"),
    ],
)
def test_the_value_of_a_path_parameter_cannot_leave_the_scope(described, value):
    where = {"in": "path", "name": "id"}
    content = openapi(
        {"/items/{id}": {"get": {"parameters": [where | described]}}},
        components={"schemas": {"Color": {"type": "string", "example": "green"}}},
    )
    (only,) = sent(chosen(content))["paths"]["/items/{id}"]["get"]["parameters"]
    assert only["schema"] == {"type": "string", "default": value}


def test_an_undeclared_path_parameter_gets_a_value():
    (only,) = sent(chosen(openapi({"/items/{id}": {"get": {}}})))["paths"]["/items/{id}"]["get"][
        "parameters"
    ]
    assert (only["name"], only["schema"]["default"]) == ("id", "1")


def test_the_headers_of_zap_and_of_the_account_cannot_be_replaced():
    names = ["X-Tenant", "Host", "authorization", "Cookie", "Content-Length", "X\r\nHost"]
    parameters = [parameter("header", name, default="a\r\nHost: b") for name in names]
    parameters += [parameter("cookie", "sid"), parameter("query", "page")]
    described = sent(chosen(openapi({"/items": {"get": {"parameters": parameters}}})))
    kept = described["paths"]["/items"]["get"]["parameters"]
    assert [(item["in"], item["name"]) for item in kept] == [
        ("header", "X-Tenant"),
        ("query", "page"),
    ]
    assert kept[0]["schema"]["default"] == "1"


def test_the_parameters_of_an_operation_replace_those_of_its_path():
    path = {
        "parameters": [parameter("path", "id", default="path"), parameter("query", "page")],
        "get": {"parameters": [parameter("path", "id", default="operation")]},
        "head": {},
    }
    item = sent(chosen(openapi({"/items/{id}": path})))["paths"]["/items/{id}"]
    values = {
        method: [p["schema"].get("default") for p in item[method]["parameters"]] for method in item
    }
    assert values == {"get": ["operation", None], "head": ["path", None]}


def test_only_the_shared_definitions_that_are_used_are_sent():
    body = {"content": {"application/json": {"schema": {"$ref": "#/components/schemas/Order"}}}}
    schemas = {
        "Order": {"properties": {"items": {"items": {"$ref": "#/components/schemas/Item"}}}},
        "Item": {"properties": {"order": {"$ref": "#/components/schemas/Order"}}},
        "Secret": {"type": "string"},
    }
    content = openapi(
        {
            "/orders": {"post": {"requestBody": body}},
            "/broken": {"post": {"requestBody": {"$ref": "#/components/requestBodies/None"}}},
            "/inside": {"post": {"requestBody": {"$ref": "#/paths/~1orders/post/requestBody"}}},
        },
        components={"schemas": schemas},
    )
    found = chosen(content, writes=True)
    assert left_out(found) == {
        "POST /orders": None,
        "POST /broken": "UNREADABLE",
        "POST /inside": "UNREADABLE",
    }
    assert set(sent(found)["components"]["schemas"]) == {"Order", "Item"}


def test_many_operations_are_sent_in_several_parts():
    content = openapi({f"/items/{number}": {"get": {}} for number in range(MAX_OPERATIONS + 10)})
    found = chosen(content)
    assert (found.kept, len(found.operations)) == (MAX_OPERATIONS, MAX_OPERATIONS + 10)
    assert list(left_out(found).values())[-10:] == ["TOO_MANY"] * 10
    sizes = [len(json.loads(part)["paths"]) for part in found.parts]
    assert sizes == [25] * 20


@pytest.mark.parametrize(
    ("content", "why"),
    [
        ("", "not an OpenAPI"),
        ("hello", "not an OpenAPI"),
        ("[1, 2", "not JSON or YAML"),
        ('{"openapi": "4.0.0", "paths": {"/": {}}}', "not an OpenAPI"),
        ('{"swagger": "1.2", "paths": {"/": {}}}', "not an OpenAPI"),
        (openapi({}), "no operation"),
        (openapi({"/": {"get": {"parameters": [{"$ref": "file:///etc/passwd"}]}}}), "other files"),
        (openapi({"/": {"$ref": "http://elsewhere.example/a.json"}}), "other files"),
        (openapi({"/": {"get": {}}}, components={"schemas": {"A": {"$ref": "a.yaml"}}}), "other"),
        ("openapi: 3.0.0\npaths: &a {/: {get: {}}}\ncomponents: *a", "aliases"),
        ('{"openapi": "3.0.0", "paths": {"/": {"get": {"x": NaN}}}}', "cannot be read"),
        ('{"openapi": "3.0.0", "paths": {"/": {"get": {"x": "\\ud800"}}}}', "cannot be read"),
        ('{"openapi": "3.0.0", "paths": ' + '{"a":' * 50_000 + "1" + "}" * 50_001, "too deeply"),
        ("x" * (MAX_BYTES + 1), "larger than 5 MB"),
    ],
)
def test_a_description_that_cannot_be_used_says_why(content, why):
    with pytest.raises(DescriptionError, match=re.escape(why)):
        read(OPENAPI, content)


def test_what_would_open_another_address_is_removed():
    schema = {
        "$id": "http://elsewhere.example/",
        "discriminator": {"propertyName": "kind", "mapping": {"a": "http://elsewhere.example/a"}},
        "properties": {"mapping": {"type": "string"}},
    }
    media = {"schema": schema, "examples": {"one": {"externalValue": "http://elsewhere.example/"}}}
    content = openapi(
        {"/items": {"post": {"requestBody": {"content": {"application/json": media}}}}}
    )
    document = chosen(content, writes=True)
    assert "elsewhere" not in document.parts[0]
    assert '"mapping"' in document.parts[0]


def test_yaml_is_read_as_json():
    content = (
        "\ufeffopenapi: 3.0\ninfo: {title: ' Shop ', version: 2024-01-02}\n"
        "paths:\n  /items:\n    get:\n      responses:\n        200: {description: ok}\n"
    )
    stored = read(OPENAPI, content)
    assert json.loads(stored)["paths"]["/items"]["get"]["responses"] == {
        "200": {"description": "ok"}
    }
    assert title_of(OPENAPI, stored) == "Shop"
    assert sent(select(OPENAPI, stored, SCOPE, allow_writes=False))["openapi"] == "3.0"


def test_a_server_that_is_not_an_address_is_told():
    content = openapi({"/items": {"get": {}}}, servers=[{"url": "http://[bad"}])
    with pytest.raises(DescriptionError, match="an address that cannot be read"):
        chosen(content)


# SOAP


def wsdl(*locations, extra="", operations=2, head=""):
    ports = "".join(
        f'<wsdl:port name="P{n}" binding="tns:B"><soap:address location="{location}"/></wsdl:port>'
        for n, location in enumerate(locations)
    )
    listed = "".join(f'<wsdl:operation name="Op{n}"/>' for n in range(operations))
    return (
        f'<?xml version="1.0" encoding="utf-16"?>{head}<wsdl:definitions name="Stock"'
        ' xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:tns="urn:stock"'
        ' xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/"'
        f' xmlns:xsd="http://www.w3.org/2001/XMLSchema">{extra}'
        f'<wsdl:binding name="B" type="tns:T">{listed}</wsdl:binding>'
        f'<wsdl:service name="S">{ports}</wsdl:service></wsdl:definitions>'
    )


def test_the_address_of_a_soap_service_becomes_the_target():
    content = wsdl("https://prod.example.com/soap/stock", f"{HOME}/api/admin/soap")
    found = chosen(content, writes=True, kind=SOAP)
    assert [(o.method, o.name, o.left_out) for o in found.operations] == [
        ("POST", "Op0", None),
        ("POST", "Op1", None),
        ("POST", "Op0", "OUT_OF_SCOPE"),
        ("POST", "Op1", "OUT_OF_SCOPE"),
    ]
    (part,) = found.parts
    assert f'location="{HOME}/soap/stock"' in part
    assert "prod.example" not in part
    assert "/api/admin" not in part
    assert title_of(SOAP, content) == "Stock"


def test_a_soap_service_is_never_called_without_the_writes():
    found = chosen(wsdl(f"{HOME}/soap"), kind=SOAP)
    assert (found.kept, found.parts) == (0, [])
    assert {o.left_out for o in found.operations} == {"WRITES"}


def test_a_large_soap_service_is_cut():
    found = chosen(wsdl(f"{HOME}/soap", operations=MAX_AT_ONCE + 5), writes=True, kind=SOAP)
    assert (found.kept, len(found.operations)) == (MAX_AT_ONCE, MAX_AT_ONCE + 5)


@pytest.mark.parametrize(
    ("content", "why"),
    [
        (wsdl(HOME, head='<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]>'), "DOCTYPE"),
        (wsdl(HOME, extra='<wsdl:import location="http://elsewhere.example/"/>'), "other files"),
        (
            wsdl(HOME, extra='<xsd:schema><xsd:include schemaLocation="a.xsd"/></xsd:schema>'),
            "other",
        ),
        (wsdl(HOME, operations=0), "no operation"),
        ("<a/>", "not a WSDL"),
        ("{}", "not XML"),
        ("", "not XML"),
    ],
)
def test_a_wsdl_that_cannot_be_used_says_why(content, why):
    with pytest.raises(DescriptionError, match=why):
        read(SOAP, content)


def test_an_import_without_a_location_opens_nothing():
    extra = '<xsd:schema><xsd:import namespace="urn:other"/></xsd:schema>'
    assert chosen(wsdl(f"{HOME}/soap", extra=extra), writes=True, kind=SOAP).kept == 2
