"""What stops a tool, whatever its own code does."""

import asyncio
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, InterfaceError

from app.modules.agent_harness.lifecycle import RunStoppedError
from app.modules.tools import catalog
from app.modules.tools.catalog import FINDING_GET, FINDING_LIST, PROJECT_OVERVIEW
from app.modules.tools.contracts import DataClassification, Tool, ToolModel, ToolPermission
from app.modules.tools.errors import ToolError
from app.modules.tools.gateway import ToolGateway
from app.modules.tools.registry import ToolsRegistry
from app.modules.tracing.contracts import stored as trace_details
from app.modules.tracing.recorder import Recorder, recording
from tests.integration.scans.test_findings import FEBRUARY

SECRET = "hunter2"
JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl"


class Nothing(ToolModel):
    pass


class Text(ToolModel):
    text: str


def sample(run: Any, **changed: Any) -> Tool[Nothing, Text]:
    fields: dict[str, Any] = {
        "name": "sample.read",
        "version": 1,
        "description": "Of a test.",
        "input": Nothing,
        "output": Text,
        "run": run,
        "permission": ToolPermission.PROJECT_READ,
        "classification": DataClassification.INTERNAL,
        "max_output_bytes": 1_000,
    }
    return Tool(**(fields | changed))


def having(gateway: ToolGateway, tool: Tool[Any, Any]) -> ToolGateway:
    gateway.registry = ToolsRegistry([tool])
    gateway.allowed = frozenset({tool.name})
    return gateway


async def refused(gateway: ToolGateway, tool: Tool[Any, Any], arguments: Any = None) -> str:
    with pytest.raises(ToolError) as caught:
        await gateway.call(tool, arguments)
    assert SECRET not in str(caught.value)
    # Nothing quotes the original failure.
    assert caught.value.__cause__ is None
    return caught.value.code


# What is given


async def test_nothing_is_given_by_default(gateway, seen):
    finding = {"findingId": await seen()}
    assert await (await gateway()).call(FINDING_GET, finding)
    for given in (
        {"allowed": frozenset(), "permissions": frozenset()},
        {"allowed": frozenset({"finding.list"})},
        # The name is not enough, nor another permission.
        {"permissions": frozenset()},
        {"permissions": frozenset({ToolPermission.PROJECT_READ})},
    ):
        assert await refused(await gateway(**given), FINDING_GET, finding) == "TOOL_NOT_ALLOWED"


async def test_a_run_without_a_project_reads_nothing(gateway):
    assert await refused(await gateway(project=None), PROJECT_OVERVIEW) == "TOOL_NOT_ALLOWED"


async def test_only_a_registered_tool_runs(gateway):
    ran: list[object] = []

    async def run(*_):
        ran.append(1)
        return Text(text="")

    tools = await gateway()
    assert await refused(tools, sample(run)) == "TOOL_NOT_FOUND"
    # Nor one that takes the name of another.
    assert await refused(tools, sample(run, name="finding.get")) == "TOOL_NOT_FOUND"
    assert ran == []


async def test_the_calls_are_limited(gateway):
    tools = await gateway(max_calls=2)
    await tools.call(PROJECT_OVERVIEW)
    # One that fails counts.
    assert await refused(tools, FINDING_LIST, {"limit": 1_000}) == "TOOL_INVALID_INPUT"
    assert await refused(tools, PROJECT_OVERVIEW) == "TOOL_CALL_LIMIT_REACHED"
    # Nor is there a way around with several at once.
    tools = await gateway(max_calls=2)
    ended = await asyncio.gather(
        *(tools.call(PROJECT_OVERVIEW) for _ in range(5)), return_exceptions=True
    )
    assert sum(isinstance(end, ToolError) for end in ended) == 3


# What comes in


@pytest.mark.parametrize(
    "arguments",
    [
        {},
        {"findingId": SECRET},
        {"findingId": 1},
        {"findingId": str(uuid4()), "projectId": str(uuid4())},
        {"findingId": str(uuid4()), "sql": "SELECT 1"},
        # Not a JSON value.
        {"findingId": uuid4()},
        {"findingId": object()},
    ],
    ids=["missing", "text", "number", "project", "unknown", "uuid", "object"],
)
async def test_wrong_arguments_are_refused(gateway, arguments):
    assert await refused(await gateway(), FINDING_GET, arguments) == "TOOL_INVALID_INPUT"


# What it reads


async def test_another_project_does_not_exist(gateway, seen):
    mine, theirs = str(uuid4()), str(uuid4())
    finding = await seen(project=theirs, name="Theirs")
    tools = await gateway(project=mine, max_calls=20)
    for tool in (
        FINDING_GET,
        catalog.FINDING_EVIDENCE,
        catalog.FINDING_OCCURRENCES,
        catalog.FINDING_RULE,
        catalog.EVIDENCE_ALERTS,
    ):
        other = str(uuid4())
        answers = [await refused(tools, tool, {"findingId": id_}) for id_ in (finding, other)]
        # Nothing tells that one of them exists.
        assert answers == ["TOOL_RESOURCE_NOT_FOUND"] * 2
    assert (await tools.call(FINDING_LIST)).data.total == 0
    overview = (await tools.call(PROJECT_OVERVIEW)).data
    assert (overview.findings, overview.scans, overview.targets_scanned) == (0, 0, 0)
    # It does exist for its own.
    owner = await gateway(project=theirs)
    assert (await owner.call(FINDING_GET, {"findingId": finding})).data.title == "Theirs"


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE findings SET title = 'x'",
        "DELETE FROM findings",
        "INSERT INTO checkpoints (thread_id, checkpoint_id, checkpoint) VALUES ('1', '1', '{}')",
        "CREATE TEMP TABLE x (id int)",
        "SET TRANSACTION READ WRITE",
    ],
)
async def test_a_tool_cannot_write(gateway, seen, db, statement):
    await seen()

    async def write(session, *_):
        await session.execute(text(statement))
        await session.commit()
        return Text(text="written")

    async def write_later(session, *rest):
        """It cannot leave the transaction of the gateway."""
        await session.commit()
        return await write(session, *rest)

    for run in (write, write_later):
        tool = sample(run)
        assert await refused(having(await gateway(), tool), tool) == "TOOL_FAILED"
    assert await db.fetchval("SELECT title FROM findings") == "XSS"


async def test_the_transaction_is_read_only(gateway):
    async def look(session, *_):
        return Text(text=await session.scalar(text("SHOW transaction_read_only")))

    tool = sample(look)
    assert (await having(await gateway(), tool).call(tool)).data.text == "on"


async def test_the_application_still_writes_afterwards(app, gateway):
    """The connections are shared, and are given back as they were."""
    tools = await gateway()
    database = app.state.resources.database
    for _ in range(3):
        await tools.call(PROJECT_OVERVIEW)
        async with database.sessions.begin() as session:
            assert await session.scalar(text("SHOW transaction_read_only")) == "off"
            await session.execute(text("UPDATE agent_runs SET attempts = attempts + 1"))


async def test_the_tables_of_the_other_service_are_out_of_reach(gateway):
    async def read(session, *_):
        await session.execute(text("SELECT email FROM public.users"))

    tool = sample(read)
    assert await refused(having(await gateway(), tool), tool) == "TOOL_FAILED"


# What comes out


@pytest.mark.parametrize(
    "answer",
    [
        None,
        {"text": "x"},
        Nothing(),
        Text.model_construct(),
        Text.model_construct(text=3),
        Text.model_construct(text=object()),
    ],
    ids=lambda answer: type(answer).__name__,
)
async def test_an_unexpected_answer_is_refused(gateway, answer):
    async def run(*_):
        return answer

    tool = sample(run)
    assert await refused(having(await gateway(), tool), tool) == "TOOL_INVALID_OUTPUT"


async def test_a_malformed_row_is_refused(gateway, seen, monkeypatch):
    finding = await seen()

    async def broken(*_):
        return {"id": finding, "title": SECRET}

    monkeypatch.setattr(catalog.queries, "project_finding", broken)
    code = await refused(await gateway(), FINDING_GET, {"findingId": finding})
    assert code == "TOOL_INVALID_OUTPUT"


async def test_a_large_answer_is_refused_and_never_cut(gateway):
    async def run(*_):
        return Text(text="x" * 101)

    tool = sample(run, max_output_bytes=100)
    assert await refused(having(await gateway(), tool), tool) == "TOOL_OUTPUT_TOO_LARGE"


async def test_the_secrets_do_not_come_out(gateway, seen, caplog):
    """The findings are masked when they are stored: this is for one that was not."""
    caplog.set_level("DEBUG")
    finding = await seen(
        name=f"Leak {JWT}", param="user@example.com", url=f"https://a:{SECRET}@shop.example.com/x"
    )
    tools = await gateway()
    read = await tools.call(FINDING_GET, {"findingId": finding})
    listed = await tools.call(FINDING_LIST)
    for content in (read.as_content(), listed.as_content(), repr(read)):
        assert "Leak" in content
        for secret in (JWT, SECRET, "user@example.com"):
            assert secret not in content


async def test_the_logs_tell_the_call_and_not_the_data(gateway, seen, caplog):
    caplog.set_level("DEBUG")
    finding = await seen(name="Very specific title", param="account")
    tools = await gateway()
    caplog.clear()
    await tools.call(FINDING_GET, {"findingId": finding})
    await refused(tools, FINDING_GET, {"findingId": SECRET})
    logs = caplog.text
    for told in ("agent.tool_called", "finding.get", "CONFIDENTIAL", "TOOL_INVALID_INPUT"):
        assert told in logs
    for hidden in ("Very specific title", "account", "shop.example.com", finding, SECRET):
        assert hidden not in logs


# What interrupts it


async def _sleeping(db) -> int:
    return await db.fetchval(
        "SELECT count(*) FROM pg_stat_activity"
        " WHERE query LIKE 'SELECT pg_sleep%' AND state = 'active' AND usename = current_user"
    )


async def _sleep(session, *_):
    await session.execute(text("SELECT pg_sleep(20)"))
    return Text(text="")


async def test_a_slow_tool_is_stopped(gateway, db):
    tool = sample(_sleep, timeout_seconds=0.3)
    tools = having(await gateway(), tool)
    # Long before the limit of PostgreSQL.
    async with asyncio.timeout(5):
        assert await refused(tools, tool) == "TOOL_TIMEOUT"
    # PostgreSQL stopped too, and the next tool works.
    assert await _sleeping(db) == 0
    assert await (await gateway()).call(PROJECT_OVERVIEW)


async def test_postgresql_stops_a_slow_query_too(gateway):
    async def run(session, *_):
        await session.execute(text("SET LOCAL statement_timeout = 100"))
        return await _sleep(session)

    tool = sample(run)
    assert await refused(having(await gateway(), tool), tool) == "TOOL_TIMEOUT"


async def test_the_end_of_the_run_stops_the_tool(gateway, db):
    """The worker gives up: it is not a failure of the tool, and nobody may hide it."""
    tool = sample(_sleep)
    task = asyncio.create_task(having(await gateway(), tool).call(tool))
    async with asyncio.timeout(4):
        while not await _sleeping(db):  # noqa: ASYNC110
            await asyncio.sleep(0.02)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert await _sleeping(db) == 0
    assert await (await gateway()).call(PROJECT_OVERVIEW)


@pytest.mark.parametrize(
    "change", ["UPDATE agent_runs SET status = 'QUEUED'", "DELETE FROM agent_runs"]
)
async def test_a_stopped_run_reads_nothing_more(gateway, db, change):
    tools = await gateway()
    await db.execute(change)
    with pytest.raises(RunStoppedError):
        await tools.call(PROJECT_OVERVIEW)


async def test_a_bug_tells_nothing(gateway, caplog):
    async def run(*_):
        raise RuntimeError(SECRET)

    tool = sample(run)
    assert await refused(having(await gateway(), tool), tool) == "TOOL_FAILED"
    assert "RuntimeError" in caplog.text
    assert SECRET not in caplog.text


@pytest.mark.parametrize("error", [ConnectionError(), InterfaceError("", {}, Exception())])
async def test_a_lost_database_is_not_a_failure_of_the_tool(gateway, error):
    """The harness delivers the run again."""

    async def run(*_):
        raise error

    tool = sample(run)
    with pytest.raises((ConnectionError, DBAPIError)):
        await having(await gateway(), tool).call(tool)


# The tools


async def test_the_overview(gateway, seen, stored, link, place):
    await seen()
    await seen(risk="LOW", plugin_id=10038, name="CSP")
    # Seen again. The third scan found nothing.
    await link(await stored({}, at=FEBRUARY))
    await stored(target=str(uuid4()))
    await seen(project=str(uuid4()))
    overview = (await (await gateway()).call(PROJECT_OVERVIEW)).data
    assert overview.model_dump() == {
        "targets_scanned": 2,
        "scans": 4,
        "findings": 2,
        "severities": {"high": 1, "medium": 0, "low": 1, "informational": 0},
        "recurring": 1,
    }


async def test_the_list(gateway, seen):
    low = await seen(risk="LOW", plugin_id=10038, name="CSP")
    high = await seen()
    tools = await gateway()
    listed = (await tools.call(FINDING_LIST)).data
    assert [str(item.id) for item in listed.items] == [high, low]
    assert set(type(listed.items[0]).model_fields) == {
        *("id", "title", "severity", "confidence", "cwe_id", "url", "last_seen_at")
    }
    first = (await tools.call(FINDING_LIST, {"limit": 1})).data
    assert (len(first.items), first.total) == (1, 2)
    [found] = (await tools.call(FINDING_LIST, {"severities": ["LOW"]})).data.items
    assert str(found.id) == low


async def test_a_finding(gateway, seen, db):
    await db.execute("UPDATE zap_rules SET solution = 'Encode it.' WHERE alert_ref = '40012'")
    finding = await seen(cwe_id=79)
    read = (await (await gateway()).call(FINDING_GET, {"findingId": finding})).data
    told = read.model_dump(mode="json", exclude={"id", "last_seen_at", "first_seen_at"})
    assert told == {
        "title": "XSS",
        "plugin_id": 40012,
        "alert_ref": "40012",
        "severity": "HIGH",
        "confidence": "MEDIUM",
        "cwe_id": 79,
        # Without the value of its query.
        "url": "https://shop.example.com/search",
        "method": "GET",
        "param": "q",
        "review_state": "UNREVIEWED",
        "tracking": "NEW",
        "occurrence_count": 1,
        "remediation": "Encode it.",
    }


async def test_the_evidence_is_only_described(gateway, proven, db):
    finding = await proven(**{"response-body": "Body of the answer", "evidence": "the answer"})
    tools = await gateway()
    result = await tools.call(catalog.FINDING_EVIDENCE, {"findingId": finding})
    assert result.data.total == 1
    [alert] = result.data.items
    assert alert.completeness == "COMPLETE"
    [exchange] = alert.exchanges
    assert (exchange.status_code, exchange.response_length, exchange.intact) == (200, 18, True)
    for content in (result.as_content(), repr(result)):
        for hidden in ("HTTP/1.1", "Authorization", "X-Powered-By", "Body of", "the answer"):
            assert hidden not in content
    # Somebody changed what is stored.
    await db.execute("UPDATE finding_evidence SET response_body = 'Other'")
    result = await tools.call(catalog.FINDING_EVIDENCE, {"findingId": finding})
    assert result.data.items[0].exchanges[0].intact is False


async def test_an_exchange_is_an_extract_around_the_quote(gateway, proven, db):
    long = "a" * 9_000 + " id=1700000001 " + "b" * 9_000
    finding = await proven(**{"response-body": long, "evidence": "1700000001"})
    tools = await gateway()
    [alert] = (await tools.call(catalog.EVIDENCE_ALERTS, {"findingId": finding})).data.items
    assert (alert.evidence, alert.has_exchange) == ("1700000001", True)

    async def read() -> catalog.ExchangeExcerpt:
        wanted = {"findingId": finding, "alertId": str(alert.alert_id)}
        found = (await tools.call(catalog.EVIDENCE_EXCHANGE, wanted)).data
        assert found.quote in {"1700000001", "X-Powered-By", "Not there"}
        return found.items[0]

    exchange = await read()
    assert exchange.quote_in_response
    assert "a id=1700000001 b" in (exchange.response_body or "")
    assert (exchange.response_body or "").startswith("aaa")
    assert 4_000 < len(exchange.response_body or "") < 4_100
    assert (exchange.response_head_whole, exchange.response_body_whole) == (True, False)
    assert exchange.intact
    assert SECRET not in exchange.request_head
    # A quote of a header, or none: the beginning of what is stored.
    await db.execute("UPDATE scan_alerts SET evidence = 'X-Powered-By'")
    exchange = await read()
    assert (exchange.response_body or "").startswith("a" * 4_000 + "\n[… 14,")
    assert exchange.quote_in_response
    await db.execute("UPDATE scan_alerts SET evidence = 'Not there'")
    assert not (await read()).quote_in_response
    # Somebody changed what is stored, and the headers have no room.
    await db.execute("UPDATE finding_evidence SET response_head = repeat('X-A: b', 2000)")
    exchange = await read()
    assert len(exchange.response_head or "") == 8_000
    assert (exchange.response_head_whole, exchange.intact) == (False, False)


async def test_the_exchange_of_another_finding_does_not_exist(gateway, proven, seen, db):
    finding = await proven()
    other = await seen(name="Other", plugin_id=10021)
    alert = await db.fetchval("SELECT scan_alert_id FROM finding_evidence")
    tools = await gateway()
    for wanted in (
        {"findingId": other, "alertId": str(alert)},
        {"findingId": finding, "alertId": str(uuid4())},
    ):
        assert await refused(tools, catalog.EVIDENCE_EXCHANGE, wanted) == "TOOL_RESOURCE_NOT_FOUND"


async def test_where_it_was_seen_and_its_rule(gateway, seen, db):
    await db.execute("UPDATE zap_rules SET solution = 'Encode it.' WHERE alert_ref = '40012'")
    about = {"findingId": await seen()}
    tools = await gateway()
    found = (await tools.call(catalog.FINDING_OCCURRENCES, about)).data
    [once] = found.items
    assert (found.total, once.url) == (1, "https://shop.example.com/search?q=1")
    assert (once.scan.signed_in, once.scan.imported, once.scan.partial) == (False, False, False)
    rule = (await tools.call(catalog.FINDING_RULE, about)).data
    assert (rule.alert_ref, rule.remediation) == ("40012", "Encode it.")


async def test_a_finding_without_evidence(gateway, seen):
    result = await (await gateway()).call(catalog.FINDING_EVIDENCE, {"findingId": await seen()})
    assert (result.data.items, result.data.total) == ([], 0)


async def test_twenty_long_findings_fit(gateway, stored, link):
    long = [
        {"name": "T" * 300, "url": f"https://shop.example.com/{n:02}{'u' * 570}", "param": None}
        for n in range(21)
    ]
    await link(await stored(*long))
    listed = (await (await gateway()).call(FINDING_LIST)).data
    assert (len(listed.items), listed.total) == (20, 21)


def test_every_query_gets_the_project() -> None:
    """The handlers have no other way to know what to read."""
    for tool in catalog.REGISTRY.list_tools():
        assert tool.run.__annotations__["project_id"] is UUID


# What is recorded


async def test_each_use_is_traced_without_what_it_read(gateway, seen):
    finding = await seen()
    tools = await gateway(allowed=frozenset({"finding.list", "finding.get"}))
    recorder = Recorder(uuid4(), 100)
    with recording(recorder):
        await tools.call(FINDING_LIST)
        assert await refused(tools, PROJECT_OVERVIEW) == "TOOL_NOT_ALLOWED"
        assert await refused(tools, FINDING_GET, {"findingId": SECRET}) == "TOOL_INVALID_INPUT"
        await tools.call(FINDING_GET, {"findingId": finding})
    listed, denied, wrong, read = recorder.take()
    assert [use.name for use in (listed, denied, wrong, read)] == [
        "finding.list",
        "project.overview",
        "finding.get",
        "finding.get",
    ]
    assert (denied.status, denied.error_code) == ("FAILED", "TOOL_NOT_ALLOWED")
    assert (wrong.status, wrong.error_code) == ("FAILED", "TOOL_INVALID_INPUT")
    details, truncated = trace_details(listed.kind, listed.details)
    assert (details.pop("output_bytes") > 0, truncated) == (True, False)
    assert details == {"version": 1, "classification": "CONFIDENTIAL", "results": 1, "sources": []}
    assert finding not in repr([use.details for use in (listed, denied, wrong, read)])
