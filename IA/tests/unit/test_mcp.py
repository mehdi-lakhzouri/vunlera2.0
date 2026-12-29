"""What may be approved, where a server may be, and which workflows get a document."""

from typing import Any

import pytest
from pydantic import ValidationError

from app.core.config import ConfigurationError, Environment, load_settings
from app.modules.agent_harness import workflows
from app.modules.agent_harness.workflow import Workflow
from app.modules.agent_harness.workflows.document_review import DOCUMENT_REVIEW
from app.modules.mcp import catalog
from app.modules.mcp.addresses import server_urls
from app.modules.mcp.catalog import APPROVED, Catalog
from app.modules.mcp.contracts import Document
from app.modules.mcp.errors import McpError
from tests.support.mcp_server import GUIDE, NOTES

SECRET = "hunter2"


@pytest.fixture
def approved(monkeypatch):
    monkeypatch.setattr(catalog, "APPROVED", Catalog([GUIDE, NOTES]))


@pytest.mark.parametrize(
    "changed",
    [
        {"name": "guide"},
        {"name": 'sample.x" onload="'},
        {"server": "Sample"},
        {"server": "http://127.0.0.1"},
        # A template, that somebody would fill in.
        {"uri": "docs://guides/{name}"},
        {"uri": "guides/headers"},
        {"uri": "docs://guides/a b"},
        {"uri": "docs://guides/a\n"},
        {"mime_type": "text/html"},
        {"mime_type": "application/octet-stream"},
        {"max_bytes": 0},
        {"max_bytes": 10_000_000},
        {"tools": ["read"]},
        {"sha256": ""},
        {"sha256": "0" * 63},
        {"sha256": "A" * 64},
    ],
    ids=str,
)
def test_a_wrong_definition_is_refused(changed: dict[str, Any]):
    assert Document(**GUIDE.model_dump()) == GUIDE
    with pytest.raises(ValidationError):
        Document(**(GUIDE.model_dump() | changed))


def test_whoever_approves_a_document_says_if_it_may_change():
    unsaid = GUIDE.model_dump(exclude={"sha256"})
    with pytest.raises(ValidationError):
        Document(**unsaid)


def test_a_name_is_given_once():
    with pytest.raises(McpError):
        Catalog([GUIDE, NOTES.model_copy(update={"name": GUIDE.name})])


def test_nothing_is_approved_yet():
    """A real server needs a review first: see "MCP documents" in the README."""
    assert APPROVED.documents == ()
    assert DOCUMENT_REVIEW.documents == frozenset()
    assert load_settings().mcp_server_urls == {}


def test_a_workflow_is_only_given_approved_documents():
    names = {document.name for document in APPROVED.documents}
    assert all(workflow.documents <= names for workflow in workflows._WORKFLOWS.values())


def test_no_workflow_with_documents_runs_in_production(monkeypatch):
    reader = Workflow(
        name=DOCUMENT_REVIEW.name,
        version=1,
        build=DOCUMENT_REVIEW.build,
        parameters=DOCUMENT_REVIEW.parameters,
        result=DOCUMENT_REVIEW.result,
        documents=frozenset({GUIDE.name}),
    )
    monkeypatch.setattr(workflows, "_WORKFLOWS", {"DOCUMENT_REVIEW": reader})
    settings = load_settings()
    assert workflows.find_workflow("DOCUMENT_REVIEW", settings) is reader
    production = settings.model_copy(update={"app_env": Environment.PRODUCTION})
    assert workflows.find_workflow("DOCUMENT_REVIEW", production) is None


# Addresses


def urls(value: str, **changed: Any) -> dict[str, str]:
    return server_urls(load_settings(mcp_server_urls=value).model_copy(update=changed))


@pytest.mark.usefixtures("approved")
@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:9000/mcp",
        "http://[::1]:9000/mcp",
        "http://localhost/mcp",
        "http://192.168.1.20:9000/mcp",
        "http://host.docker.internal:9000/mcp",
        "https://docs.internal/mcp",
        "https://docs.example.com",
    ],
)
def test_an_address_is_accepted(url):
    assert urls(f" sample = {url} ,") == {"sample": url}


@pytest.mark.usefixtures("approved")
@pytest.mark.parametrize(
    "url",
    [
        "",
        "docs.internal/mcp",
        "file:///etc/passwd",
        "stdio://server",
        f"https://user:{SECRET}@docs.internal/mcp",
        f"https://docs.internal/mcp?key={SECRET}",
        f"https://docs.internal/mcp#{SECRET}",
        "https://docs.internal:0/mcp",
        "https://docs.internal:99999/mcp",
        "https://docs.internal/a b",
        # Not on this machine nor on its network.
        "http://docs.example.com/mcp",
        "http://8.8.8.8/mcp",
        # The metadata servers of the clouds, and other spellings of an address.
        "http://169.254.169.254/mcp",
        "https://[::ffff:169.254.169.254]/mcp",
        "https://0.0.0.0/mcp",
        "https://2852039166/mcp",
        "https://127.1/mcp",
    ],
)
def test_another_address_is_refused(url):
    with pytest.raises(ConfigurationError, match="MCP_SERVER_URLS") as caught:
        urls(f"sample={url}")
    assert SECRET not in str(caught.value)
    assert not url or url not in str(caught.value)


@pytest.mark.usefixtures("approved")
def test_production_needs_https():
    production = {"app_env": Environment.PRODUCTION}
    assert urls("sample=https://10.0.0.5/mcp", **production)
    for url in ("http://10.0.0.5/mcp", "http://127.0.0.1/mcp"):
        with pytest.raises(ConfigurationError, match="HTTPS"):
            urls(f"sample={url}", **production)


def test_the_environment_approves_no_server():
    with pytest.raises(ConfigurationError, match="does not approve") as caught:
        urls("sample=http://127.0.0.1:9000/mcp")
    assert "127.0.0.1" not in str(caught.value)


@pytest.mark.parametrize("value", ["http://127.0.0.1/mcp", "sample", "a=http://b,a=http://c"])
def test_a_malformed_list_is_refused(monkeypatch, value):
    monkeypatch.setenv("MCP_SERVER_URLS", value)
    with pytest.raises(ConfigurationError, match="MCP_SERVER_URLS: must look like"):
        load_settings()
