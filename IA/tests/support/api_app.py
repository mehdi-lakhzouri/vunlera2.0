"""An application with three APIs that none of its pages shows. Only for a real ZAP."""

import json
import threading
from collections.abc import Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ELSEWHERE = "https://prod.example.com"
OPENAPI = json.dumps(
    {
        "openapi": "3.0.3",
        "info": {"title": "Shop", "version": "1"},
        "servers": [{"url": ELSEWHERE}],
        "paths": {
            "/items": {
                "get": {"responses": {"200": {"description": "OK"}}},
                "post": {"responses": {"201": {"description": "Created"}}},
            },
            "/items/{id}": {
                "get": {
                    "parameters": [
                        {"name": "id", "in": "path", "required": True, "schema": {"type": "string"}}
                    ],
                    "responses": {"200": {"description": "OK"}},
                }
            },
            "/admin/users": {"get": {"responses": {"200": {"description": "OK"}}}},
        },
    }
)
WSDL = f"""<?xml version="1.0" encoding="UTF-8"?>
<wsdl:definitions name="Stock" targetNamespace="urn:stock" xmlns:tns="urn:stock"
    xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <wsdl:types>
    <xsd:schema targetNamespace="urn:stock" elementFormDefault="qualified">
      <xsd:element name="Find"><xsd:complexType><xsd:sequence>
        <xsd:element name="name" type="xsd:string"/>
      </xsd:sequence></xsd:complexType></xsd:element>
      <xsd:element name="Found"><xsd:complexType><xsd:sequence>
        <xsd:element name="count" type="xsd:int"/>
      </xsd:sequence></xsd:complexType></xsd:element>
    </xsd:schema>
  </wsdl:types>
  <wsdl:message name="FindIn"><wsdl:part name="parameters" element="tns:Find"/></wsdl:message>
  <wsdl:message name="FindOut"><wsdl:part name="parameters" element="tns:Found"/></wsdl:message>
  <wsdl:portType name="StockPort">
    <wsdl:operation name="Find">
      <wsdl:input message="tns:FindIn"/><wsdl:output message="tns:FindOut"/>
    </wsdl:operation>
  </wsdl:portType>
  <wsdl:binding name="StockSoap" type="tns:StockPort">
    <soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
    <wsdl:operation name="Find">
      <soap:operation soapAction="urn:stock:Find"/>
      <wsdl:input><soap:body use="literal"/></wsdl:input>
      <wsdl:output><soap:body use="literal"/></wsdl:output>
    </wsdl:operation>
  </wsdl:binding>
  <wsdl:service name="Stock">
    <wsdl:port name="StockSoap" binding="tns:StockSoap">
      <soap:address location="{ELSEWHERE}/soap"/>
    </wsdl:port>
  </wsdl:service>
</wsdl:definitions>"""


def _named(kind: str, name: str) -> dict[str, object]:
    return {"kind": kind, "name": name, "ofType": None}


def _type(kind: str, name: str, field: str | None = None) -> dict[str, object]:
    argument = {"name": "id", "type": _named("SCALAR", "String"), "defaultValue": None}
    of = {"name": field, "args": [argument], "type": _named("SCALAR", "String")}
    return {
        "kind": kind,
        "name": name,
        "fields": [of | {"isDeprecated": False}] if field else None,
        "interfaces": [] if field else None,
    }


SCHEMA = json.dumps(
    {
        "data": {
            "__schema": {
                "queryType": {"name": "Query"},
                "mutationType": {"name": "Mutation"},
                "subscriptionType": None,
                "types": [
                    _type("OBJECT", "Query", "item"),
                    _type("OBJECT", "Mutation", "removeItem"),
                    _type("SCALAR", "String"),
                    _type("SCALAR", "Boolean"),
                ],
                "directives": [],
            }
        }
    }
)


class _Shop(BaseHTTPRequestHandler):
    def _reply(self, body: str, kind: str = "application/json", status: int = 200) -> None:
        content = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def _answer(self) -> None:
        asked = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        path = self.path.split("?")[0]
        assert isinstance(self.server, ApiApp)
        self.server.asked.append((self.command, path))
        if path == "/":
            self._reply('<html><a href="/about">About</a></html>', "text/html")
        elif path == "/openapi.json":
            self._reply(OPENAPI)
        elif path == "/graphql":
            whole = "__schema" in asked or "__schema" in self.path
            self._reply(SCHEMA if whole else '{"data": {"item": "one", "removeItem": "one"}}')
        elif path == "/soap":
            self._reply("<ok/>", "text/xml")
        elif path.startswith(("/items", "/about", "/admin")):
            self._reply('{"items": []}')
        else:
            self._reply("{}", status=404)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = _answer  # noqa: N815

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


class ApiApp(ThreadingHTTPServer):
    def __init__(self) -> None:
        super().__init__(("127.0.0.1", 0), _Shop)
        # Method and path, in order.
        self.asked: list[tuple[str, str]] = []


@contextmanager
def api_app() -> Generator[ApiApp]:
    with ApiApp() as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        yield server
        server.shutdown()
