"""The description of an API that a scan calls. ZAP is a stub: see import_stub.py."""

import asyncio
import json
from uuid import uuid4

import pytest

from app.modules.scans import runner
from tests.integration.scans.conftest import LAB_SCOPE, reaches, start_body, untouched
from tests.support.processes import ROOT, run
from tests.support.scan_stub import APP

ITEMS = {"/items": {"get": {}, "post": {}}, "/admin/users": {"get": {}}, "/logout": {"get": {}}}
WSDL = (
    '<wsdl:definitions name="Stock" xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/"'
    ' xmlns:tns="urn:s" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/">'
    '<wsdl:binding name="B" type="tns:T"><wsdl:operation name="Find"/></wsdl:binding>'
    '<wsdl:service name="S"><wsdl:port name="P" binding="tns:B">'
    '<soap:address location="https://prod.example.com/soap"/></wsdl:port></wsdl:service>'
    "</wsdl:definitions>"
)


def openapi(paths=ITEMS):
    return json.dumps({"openapi": "3.0.3", "info": {"title": "Shop"}, "paths": paths})


@pytest.fixture
def upload(data):
    async def add(content=None, kind="OPENAPI", **options):
        body = {"id": str(uuid4()), "format": kind, "fileName": "api.json"}
        found = await data(
            "POST", "/api-descriptions", body | {"content": content or openapi()}, **options
        )
        return found["id"]

    return add


def asks(**changes):
    return {"apiImport": {"format": "OPENAPI"} | changes}


async def refused(api, *call, **options):
    response = await api(*call, **options)
    assert response.status_code == 400, response.text
    return response.json()["error"]["details"]


# Preparing


async def test_the_preview_shows_what_a_file_would_call(data, upload):
    file = await upload()
    asked = {"type": "BASELINE", "scope": LAB_SCOPE}
    preview = await data("POST", "/preview", asked | asks(descriptionId=file))
    assert (preview["issues"], preview["notices"]) == ([], [])
    assert preview["api"] == {
        "title": "Shop",
        "kept": 1,
        "total": 4,
        "operations": [
            {"method": "GET", "name": "/items", "leftOut": None},
            {"method": "POST", "name": "/items", "leftOut": "WRITES"},
            {"method": "GET", "name": "/admin/users", "leftOut": "OUT_OF_SCOPE"},
            {"method": "GET", "name": "/logout", "leftOut": "SIGNS_OUT"},
        ],
    }
    reference = preview["configuration"]["apiImport"]
    assert (reference["file"]["name"], reference["allowWrites"]) == ("api.json", False)

    preview = await data("POST", "/preview", asked | asks(descriptionId=file, allowWrites=True))
    assert preview["api"]["kept"] == 2
    assert [notice["field"] for notice in preview["notices"]] == ["apiImport.allowWrites"]


@pytest.mark.parametrize(
    ("choice", "field"),
    [
        ({"address": f"{APP}/admin/openapi.json"}, "apiImport.address"),
        ({"address": "https://elsewhere.example.com/openapi.json"}, "apiImport.address"),
        ({"format": "GRAPHQL", "address": f"{APP}/graphql"}, "apiImport.allowWrites"),
        ({"format": "SOAP", "address": f"{APP}/stock?wsdl"}, "apiImport.allowWrites"),
    ],
)
async def test_the_preview_tells_what_is_wrong(data, choice, field):
    asked = {"type": "DISCOVERY", "scope": LAB_SCOPE} | asks(**choice)
    preview = await data("POST", "/preview", asked)
    assert [issue["field"] for issue in preview["issues"]] == [field]
    assert preview["api"] is None


async def test_a_file_without_anything_to_call_cannot_be_validated(data, api, upload):
    file = await upload(openapi({"/admin/users": {"get": {}}}))
    body = {"id": str(uuid4()), "name": "API", "type": "BASELINE"}
    scan = await data("POST", "", body | asks(descriptionId=file))
    (issue,) = await refused(api, "POST", f"/{scan['id']}/validate", {"scope": LAB_SCOPE})
    assert issue["field"] == "apiImport"


async def test_zap_needs_the_add_on(data, db):
    await db.execute(
        "UPDATE zap_settings SET add_ons = (SELECT jsonb_agg(a) FROM jsonb_array_elements(add_ons)"
        " AS a WHERE a ->> 'id' <> 'graphql')"
    )
    choice = asks(format="GRAPHQL", address=f"{APP}/graphql", allowWrites=True)
    asked = {"type": "BASELINE", "scope": LAB_SCOPE} | choice
    (issue,) = (await data("POST", "/preview", asked))["issues"]
    assert issue == {"field": "zap", "message": "ZAP lacks an add-on for GRAPHQL_IMPORT."}
    engines = {e["engine"]: e["available"] for e in (await data("GET", "/options"))["engines"]}
    assert (engines["GRAPHQL_IMPORT"], engines["OPENAPI_IMPORT"]) == (False, True)


@pytest.mark.parametrize(
    "choice",
    [
        {},
        {"address": f"{APP}/openapi.json", "descriptionId": str(uuid4())},
        {"format": "GRAPHQL", "descriptionId": str(uuid4())},
        {"address": "ftp://app.lab/openapi.json"},
        {"address": "http://user:secret@app.lab:3000/openapi.json"},
        # Nobody uploaded it.
        {"descriptionId": str(uuid4())},
    ],
)
async def test_an_incomplete_choice_is_refused(api, choice):
    body = {"id": str(uuid4()), "name": "API", "type": "BASELINE"} | asks(**choice)
    details = await refused(api, "POST", "", body)
    assert details[0]["field"].startswith("apiImport")


async def test_a_file_belongs_to_one_target_and_one_format(api, upload):
    file = await upload(target=str(uuid4()))
    body = {"id": str(uuid4()), "name": "API", "type": "BASELINE"}
    (detail,) = await refused(api, "POST", "", body | asks(descriptionId=file))
    assert detail["field"] == "apiImport.descriptionId"
    file = await upload()
    choice = asks(descriptionId=file, format="SOAP", allowWrites=True)
    (detail,) = await refused(api, "POST", "", body | choice)
    assert detail["field"] == "apiImport.descriptionId"


@pytest.mark.parametrize(
    ("kind", "content", "why"),
    [
        ("OPENAPI", "hello", "is not an OpenAPI 3 or Swagger 2.0 description"),
        ("SOAP", "<!DOCTYPE a><a/>", "holds a DOCTYPE, which is refused"),
    ],
)
async def test_a_wrong_file_says_why(api, db, kind, content, why):
    body = {"id": str(uuid4()), "format": kind, "fileName": "api", "content": content}
    assert await refused(api, "POST", "/api-descriptions", body) == [
        {"field": "content", "messages": [why]}
    ]
    assert await db.fetchval("SELECT count(*) FROM scan_api_descriptions") == 0


async def test_the_name_of_a_file_is_plain_text(api):
    body = {"id": str(uuid4()), "format": "OPENAPI", "content": openapi()}
    for name in ("", "a\0b", "x" * 201):
        (detail,) = await refused(api, "POST", "/api-descriptions", body | {"fileName": name})
        assert detail["field"] == "fileName"


async def test_a_large_file_is_accepted_up_to_its_limit(api, upload):
    await upload(openapi({"/items": {"get": {"description": "x" * 4_000_000}}}))
    body = {"id": str(uuid4()), "format": "OPENAPI", "fileName": "api"}
    (detail,) = await refused(
        api, "POST", "/api-descriptions", body | {"content": "x" * (5 * 1_048_576 + 1)}
    )
    assert detail["messages"] == ["is larger than 5 MB"]


async def test_a_file_lasts_as_long_as_its_scans(data, upload, db):
    used, old, recent = await upload(), await upload(), await upload()
    body = {"id": str(uuid4()), "name": "API", "type": "BASELINE"}
    scan = await data("POST", "", body | asks(descriptionId=used))
    assert scan["apiImport"] == {
        "format": "OPENAPI",
        "address": None,
        "descriptionId": used,
        "allowWrites": False,
    }
    await db.execute(
        "UPDATE scan_api_descriptions SET created_at = now() - interval '2 days'"
        " WHERE id = ANY($1)",
        [used, old],
    )
    added = await upload()
    kept = {str(row["id"]) for row in await db.fetch("SELECT id FROM scan_api_descriptions")}
    assert kept == {used, recent, added}

    # Changing something else keeps the choice.
    path = f"/{scan['id']}"
    assert (await data("PATCH", path, {"name": "Renamed"}))["apiImport"]["descriptionId"] == used
    assert (await data("PATCH", path, {"apiImport": None}))["apiImport"] is None
    await data("PATCH", path, asks(descriptionId=used))
    await data("DELETE")
    assert await db.fetchval("SELECT count(*) FROM scan_api_descriptions") == 0


# Running


async def test_calls_a_file_before_it_analyses(run_scan, data, upload, lab):
    lab.browser_pages = [f"{APP}/#/login"]
    scan = await run_scan(**asks(descriptionId=await upload()))
    assert (scan["status"], scan["error"], scan["summary"]["warnings"]) == ("COMPLETED", None, [])
    assert lab.sent == [("GET", f"{APP}/items")]
    assert lab.imported_as == [None]
    assert scan["summary"]["apiImport"] == {
        "operations": 1,
        "leftOut": 3,
        "requests": 1,
        "problem": None,
    }
    order = ["clientSpider/scan", "openapi/importFile", "spider/scan"]
    assert [call for call in lab.called if call in order] == order
    found = (await data("GET", f"/{scan['id']}/resources"))["items"]
    sources = {item["url"]: item["source"] for item in found}
    assert sources[f"{APP}/items"] == "API_IMPORT"
    assert sources[f"{APP}/about"] == "TRADITIONAL_SPIDER"
    assert untouched(lab)


async def test_writes_only_when_they_are_allowed(run_scan, upload, lab):
    await run_scan(**asks(descriptionId=await upload(), allowWrites=True))
    assert sorted(lab.sent) == [("GET", f"{APP}/items"), ("POST", f"{APP}/items")]


async def test_signs_in_an_openapi_import(run_scan, upload, account, lab):
    choices = asks(descriptionId=await upload()) | {"authProfileId": await account("BROWSER")}
    scan = await run_scan(**choices)
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert lab.imported_as == ["7"]
    # Once the browsers are done: they sign in by themselves.
    signs_in = lab.called.index("users/authenticateAsUser", lab.called.index("clientSpider/scan"))
    assert signs_in < lab.called.index("openapi/importFile")
    assert untouched(lab)


async def test_reads_an_address_of_the_target(run_scan, lab):
    lab.documents[f"{APP}/openapi.json"] = openapi()
    scan = await run_scan(**asks(address=f"{APP}/openapi.json"))
    assert (scan["status"], scan["summary"]["apiImport"]["leftOut"]) == ("COMPLETED", 3)
    assert lab.sent == [("GET", f"{APP}/items")]


async def test_calls_a_soap_service_on_the_target(run_scan, upload, lab):
    choice = asks(format="SOAP", descriptionId=await upload(WSDL, "SOAP"), allowWrites=True)
    scan = await run_scan(**choice)
    assert (scan["status"], lab.sent) == ("COMPLETED", [("POST", f"{APP}/soap")])
    assert untouched(lab)


async def test_calls_a_graphql_api_by_its_address(run_scan, lab):
    choice = asks(format="GRAPHQL", address=f"{APP}/graphql", allowWrites=True)
    scan = await run_scan(**choice)
    assert (scan["status"], lab.sent) == ("COMPLETED", [("POST", f"{APP}/graphql")] * 3)
    counts = scan["summary"]["apiImport"]
    assert (counts["operations"], counts["leftOut"], counts["requests"]) == (None, None, 4)
    # Nothing was sent to it: this import needs no file.
    assert "core/fileUpload" not in lab.called


async def test_many_operations_are_imported_in_parts(run_scan, upload, lab):
    lab.failures["openapi/importFile"] = 1
    paths = {f"/items/{{id}}/{number}": {"get": {}} for number in range(60)}
    scan = await run_scan(**asks(descriptionId=await upload(openapi(paths))))
    assert lab.called.count("openapi/importFile") == 3
    # The refused part is told, and does not stop the others.
    assert (scan["status"], scan["summary"]["warnings"]) == ("COMPLETED", ["API_PARTLY_IMPORTED"])
    assert len(lab.sent) == 35
    assert lab.sent[0] == ("GET", f"{APP}/items/1/25")


@pytest.mark.parametrize(
    ("arrange", "problem"),
    [
        (lambda lab: setattr(lab, "file_transfer", False), "ZAP does not accept files"),
        (lambda lab: lab.documents.clear(), "is not an OpenAPI 3"),
        (lambda lab: lab.redirections.update({"/openapi.json": "/login"}), "the status is 302"),
        (
            lambda lab: lab.documents.update(
                {f"{APP}/openapi.json": openapi({"/admin/a": {"get": {}}})}
            ),
            "No operation",
        ),
    ],
)
async def test_a_description_that_cannot_be_used_ends_the_scan_at_once(
    run_scan, lab, arrange, problem
):
    lab.documents[f"{APP}/openapi.json"] = openapi()
    arrange(lab)
    scan = await run_scan(**asks(address=f"{APP}/openapi.json"))
    assert (scan["status"], scan["error"]) == ("FAILED", "API_IMPORT_FAILED")
    assert problem in scan["summary"]["apiImport"]["problem"]
    assert not any("Spider" in call and call.endswith("/scan") for call in called_with(lab))
    assert untouched(lab)


def called_with(lab):
    return [call for call, params in lab.calls if params]


async def test_an_import_without_any_request_is_not_a_success(run_scan, lab):
    lab.failures["graphql/importUrl"] = 1
    choice = asks(format="GRAPHQL", address=f"{APP}/graphql", allowWrites=True)
    scan = await run_scan(**choice)
    assert (scan["status"], scan["error"]) == ("FAILED", "API_IMPORT_FAILED")
    assert "introspection" in scan["summary"]["apiImport"]["problem"]
    # What the browser found before is kept.
    assert scan["summary"]["resources"] == 2


async def test_a_redirection_out_of_the_scope_stops_the_scan(run_scan, upload, lab):
    lab.redirected["/items"] = "http://elsewhere.example/"
    scan = await run_scan(**asks(descriptionId=await upload()))
    assert (scan["status"], scan["error"]) == ("FAILED", "OUT_OF_SCOPE")
    assert "spider/scan" not in lab.called
    assert untouched(lab)


async def test_zap_cannot_widen_its_context(run_scan, upload, lab):
    def widen() -> None:
        list(lab.contexts.values())[-1]["include"].append("http://elsewhere.example/.*")

    lab.hooks["openapi/importFile"] = widen
    scan = await run_scan(**asks(descriptionId=await upload()))
    assert (scan["status"], scan["error"]) == ("FAILED", "OUT_OF_SCOPE")
    assert untouched(lab)


async def test_an_altered_file_is_never_called(data, upload, queue, app, zap, lab, ready, db):
    file = await upload()
    scan = await ready(**asks(descriptionId=file))
    await data("POST", f"/{scan}/start", start_body())
    await db.execute(
        "UPDATE scan_api_descriptions SET content = replace(content, '/items', '/other')"
    )
    await runner.run_scan(app.state.resources, queue.pop())
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "NOT_ALLOWED")
    assert lab.sent == []


async def test_a_cancellation_waits_for_the_end_of_the_import(
    data, upload, queue, app, zap, lab, ready
):
    lab.delays["openapi/importFile"] = 0.5
    paths = {f"/items/{number}": {"get": {}} for number in range(60)}
    scan = await ready(**asks(descriptionId=await upload(openapi(paths))))
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "API_IMPORT")
    await data("POST", f"/{scan}/cancel")
    await job
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["summary"]["partial"]) == ("CANCELLED", True)
    # The first part went to its end, and no other one started.
    assert (lab.called.count("openapi/importFile"), len(lab.sent)) == (1, 25)
    assert untouched(lab)


async def test_an_import_that_does_not_end_is_not_a_success(run_scan, upload, lab, monkeypatch):
    monkeypatch.setattr("app.integrations.zap.api_imports.IMPORT_SECONDS", 0.2)
    lab.delays["openapi/importFile"] = 1
    scan = await run_scan(**asks(descriptionId=await upload()))
    assert (scan["status"], scan["error"]) == ("FAILED", "STOP_NOT_CONFIRMED")


async def test_the_migration_can_be_undone(run_scan, upload, db):
    await run_scan(**asks(descriptionId=await upload()))
    for command in (("downgrade", "0028_zap_callbacks"), ("upgrade", "head")):
        result = run("alembic", "-c", str(ROOT / "alembic.ini"), *command)
        assert result.returncode == 0, result.stderr
    assert await db.fetchval("SELECT count(*) FROM scans WHERE api_import IS NULL") == 1
