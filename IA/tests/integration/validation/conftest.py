"""Runs of the Validation Agent, with a model that plays decisions written by the tests."""

import json
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import uuid4

import asyncpg
import httpx
import pytest

from tests.integration.agent_harness.conftest import ACTOR
from tests.integration.ai.conftest import created
from tests.integration.scans.test_evidence import with_messages
from tests.integration.scans.test_import import body, reported
from tests.integration.tools.conftest import (
    _empty,
    _no_run,
    _tables,
    add_model,
    add_provider,
    api,
    call,
    data,
    db,
    gateway,
    limits,
    link,
    place,
    queue,
    seen,
    stored,
    stub,
    work,
)
from tests.integration.tracing.conftest import asked, exporting, remote, traces
from tests.support.llm_stub import LlmStub
from tests.support.tokens import bearer, service_token

__all__ = [
    "_empty",
    "_no_run",
    "_tables",
    "add_model",
    "add_provider",
    "api",
    "asked",
    "call",
    "data",
    "db",
    "exporting",
    "gateway",
    "limits",
    "link",
    "place",
    "queue",
    "remote",
    "seen",
    "stored",
    "stub",
    "traces",
    "work",
]

NO_SNIFF = 10021
POWERED_BY = 10037
TIMESTAMP = 10096
SQL_INJECTION = 40018
# Remote OS command injection: no category of the agent has it.
UNSUPPORTED = 90020
# What the agent must never leave outside of its proposal.
THOUGHT = "A thought that nobody should keep"

type Step = dict[str, Any] | str | Callable[[dict[str, Any]], dict[str, Any]]


def decision(kind: str, **fields: Any) -> dict[str, Any]:
    return {
        "assessment": THOUGHT,
        "open_questions": [],
        "decision": kind,
        "source": None,
        "verdict": None,
        "excerpts": [],
        "supporting": [],
        "contradicting": [],
        "knowledge": [],
    } | fields


def read(source: str, reference: str | None = None) -> dict[str, Any]:
    return decision("CONTINUE", source=f"{source} of {reference}" if reference else source)


def conclude(verdict: str, *supporting: str, **fields: Any) -> dict[str, Any]:
    said = {"assessment": "The answer has no such header."} | fields
    if verdict == "INCONCLUSIVE":
        said = {"open_questions": ["The answer of the server."]} | said
    return decision("COMPLETE", verdict=verdict, supporting=[*supporting], **said)


def escalate(**fields: Any) -> dict[str, Any]:
    said = {"assessment": "The answers disagree.", "open_questions": ["Which answer is current."]}
    return decision("ESCALATE", **said | fields)


@pytest.fixture
async def agent(call, add_provider, add_model, limits, stub: LlmStub) -> dict[str, Any]:
    """The profile of the agent. The stub speaks as a provider outside, so it is allowed here."""
    model = await add_model(await add_provider(), "gpt-4.1")
    profile = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 4_000}
    await created(call("PUT", "profiles/REASONING", profile | {"maxRetries": 0}))
    limits(agent_cloud_confidential_data=True)
    return model


@pytest.fixture
def plays(agent, stub: LlmStub) -> Callable[..., None]:
    """One step for each request. The last one repeats."""

    def script(*steps: Step) -> None:
        left = [*steps]

        def answer(request: dict[str, Any]) -> dict[str, Any]:
            step = left.pop(0) if len(left) > 1 else left[0]
            if callable(step):
                step = step(request)
            return {"content": step if isinstance(step, str) else json.dumps(step)}

        stub.model = answer

    return script


@pytest.fixture
def recorded(client: httpx.AsyncClient, db: asyncpg.Connection, place) -> Callable[..., Any]:
    """A finding whose request and answer are kept: one alert for each answer."""

    async def add(rule: int, *headers: str, evidence: str = "", **message: str) -> str:
        answers = [
            with_messages(
                f"https://shop.example.com/a?id={number}",
                evidence=evidence,
                **{"response-header": f"HTTP/1.1 200 OK\r\n{header}\r\n\r\n"} | message,
            )
            for number, header in enumerate(headers)
        ]
        response = await client.post(
            "/api/v1/scans/import",
            params={"targetId": place["targetId"]},
            json=body(reported(rule, *answers)),
            headers=bearer(service_token(actorId=ACTOR, projectId=place["projectId"])),
        )
        assert response.status_code < 300, response.text
        return str(await db.fetchval("SELECT id FROM findings WHERE plugin_id = $1", rule))

    return add


@pytest.fixture
def begin(data, queue, place) -> Callable[..., Awaitable[str]]:
    async def start(finding: str, project: str = place["projectId"]) -> str:
        sent = {
            "id": str(uuid4()),
            "workflow": "FINDING_VALIDATION",
            "parameters": {"findingId": finding},
        }
        return (await data("POST", "", sent, projectId=project))["id"]

    return start


@pytest.fixture
def validate(begin, data, work, place) -> Callable[..., Awaitable[dict[str, Any]]]:
    async def run(finding: str, project: str = place["projectId"]) -> dict[str, Any]:
        started = await begin(finding, project)
        await work(started)
        return await data("GET", f"/{started}", projectId=project)

    return run


@pytest.fixture
def ask(client: httpx.AsyncClient, place) -> Callable[..., Awaitable[Any]]:
    """The routes of the analyses of a finding, as backend-next calls them."""

    async def send(
        method: str,
        finding: str,
        path: str = "",
        body: Any = None,
        status: int = 200,
        **claims: Any,
    ) -> Any:
        response = await client.request(
            method,
            f"/api/v1/findings/{finding}/analyses{path}",
            json=body,
            headers=bearer(
                service_token(**({"projectId": place["projectId"], "actorId": ACTOR} | claims))
            ),
        )
        assert response.status_code == status, response.text
        answered = response.json()
        return answered["data"] if status < 400 else answered["error"]["message"]

    return send


@pytest.fixture
def analyses(ask) -> Callable[..., Awaitable[Any]]:
    """Only what was proposed."""

    async def of(finding: str) -> list[dict[str, Any]]:
        items = (await ask("GET", finding))["items"]
        return [item["analysis"] for item in items if item["analysis"]]

    return of


def situation(request: dict[str, Any]) -> str:
    """The end of the instructions: where the run is."""
    return request["messages"][0]["content"].split("# Where you are")[1].split("# Rules")[0]
