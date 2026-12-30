"""What a trace may hold, and how it is put together, without any service."""

import asyncio
import json
from datetime import UTC, datetime, timedelta
from uuid import RFC_4122, uuid4

import pytest

from app.ai.enums import ProfileName
from app.ai.errors import LlmError, LlmErrorCode
from app.core.config import ConfigurationError, load_settings
from app.modules.agent_harness.errors import RunStoppedError
from app.modules.context.contracts import BlockKind, DataClassification
from app.modules.tools.errors import ToolError, ToolErrorCode
from app.modules.tracing.contracts import MAX_DETAILS_BYTES, stored
from app.modules.tracing.enums import SpanKind, TraceStatus
from app.modules.tracing.recorder import (
    Recorder,
    error_code,
    recording,
    span,
    time_ordered_id,
)

SECRET = "password=hunter2"
TOOL = {"version": 1, "classification": DataClassification.INTERNAL}


def recorder(max_spans: int = 100) -> Recorder:
    return Recorder(uuid4(), max_spans)


@pytest.mark.parametrize(
    ("kind", "details"),
    [
        (SpanKind.STEP, {"input": SECRET}),
        (SpanKind.TOOL, TOOL | {"arguments": {"q": SECRET}}),
        (SpanKind.TOOL, TOOL | {"version": SECRET}),
        (SpanKind.TOOL, TOOL | {"classification": SECRET}),
        (SpanKind.TOOL, TOOL | {"sources": ["http://target.internal/?token=1"]}),
        (SpanKind.TOOL, TOOL | {"sources": [f"https://owasp.org/ {SECRET}"]}),
        (SpanKind.SKILL, {"version": "1.0.0", "sha256": SECRET}),
        (
            SpanKind.MODEL,
            {"profile": ProfileName.FAST, "answer_format": f"a {SECRET}", "local_only": True},
        ),
        (SpanKind.REVIEW, {"answer": SECRET}),
        (SpanKind.DOCUMENT, {"classification": DataClassification.INTERNAL}),
    ],
)
def test_what_the_contract_does_not_know_is_not_written(kind, details, caplog):
    assert stored(kind, details) == ({}, True)
    assert "hunter2" not in caplog.text


def test_a_long_list_loses_its_end_and_says_so():
    block = {
        "kind": BlockKind.TOOL_RESULT,
        "name": "finding.get",
        "classification": DataClassification.CONFIDENTIAL,
        "input_tokens": 100,
        "kept": True,
    }
    context = {"max_tokens": 1, "input_tokens": 1, "duplicates": 0, "sha256": "a" * 64}
    whole, cut = stored(SpanKind.CONTEXT, context | {"blocks": [block] * 3})
    assert (len(whole["blocks"]), cut) == (3, False)
    kept, cut = stored(SpanKind.CONTEXT, context | {"blocks": [block] * 200})
    assert cut
    assert 5 < len(kept["blocks"]) < 200
    assert len(json.dumps(kept)) <= MAX_DETAILS_BYTES


def test_an_error_is_told_by_a_code_or_a_class():
    assert error_code(LlmError(LlmErrorCode.TIMEOUT, SECRET)) == "LLM_TIMEOUT"
    assert error_code(ToolError(ToolErrorCode.TOOL_NOT_ALLOWED, SECRET)) == "TOOL_NOT_ALLOWED"
    assert error_code(ValueError(SECRET)) == "ValueError"
    strange = type(f"No {SECRET}", (Exception,), {})
    assert error_code(strange()) == "UNKNOWN"


def test_the_spans_are_nested_and_ended():
    told = recorder()
    with recording(told):
        with span(SpanKind.MODEL, "FAST") as asked, span(SpanKind.SKILL, "document-review"):
            pass
        with pytest.raises(ValueError, match="hunter2"), span(SpanKind.TOOL, "finding.get"):
            raise ValueError(SECRET)
        with pytest.raises(RunStoppedError), span(SpanKind.TOOL, "finding.list"):
            raise RunStoppedError
    skill, model, failed, stopped = told.take()
    assert (skill.parent_id, model.parent_id) == (asked.id, None)
    assert (failed.status, failed.error_code) == (TraceStatus.FAILED, "ValueError")
    assert (stopped.status, stopped.error_code) == (TraceStatus.CANCELLED, None)
    assert told.take() == []


async def test_parallel_operations_keep_their_own_parent():
    told = recorder()

    async def use(name: str) -> None:
        with span(SpanKind.MODEL, name):
            await asyncio.sleep(0)
            with span(SpanKind.SKILL, f"of-{name}"):
                await asyncio.sleep(0)

    with recording(told):
        await asyncio.gather(use("a"), use("b"))
    ended = told.take()
    names = {of.id: of.name for of in ended}
    assert {(names[of.parent_id], of.name) for of in ended if of.parent_id} == {
        ("a", "of-a"),
        ("b", "of-b"),
    }


def test_nothing_is_recorded_outside_a_run():
    with span(SpanKind.TOOL, "finding.get") as use:
        pass
    # So the usage log gets no reference either.
    assert use.reference is None


def test_a_dropped_span_has_no_recorded_child():
    told = recorder(max_spans=1)
    with recording(told):
        with span(SpanKind.MODEL, "FAST") as kept:
            pass
        with span(SpanKind.MODEL, "FAST") as dropped, span(SpanKind.SKILL, "document-review"):
            pass
    assert [of.id for of in told.take()] == [kept.id]
    assert (dropped.reference, told.dropped) == (None, 2)


def test_a_name_is_an_identifier():
    with span(SpanKind.TOOL, f"finding {SECRET}") as use:
        pass
    assert use.name == "unnamed"


def test_an_identifier_follows_the_time_and_stays_the_same():
    now, source = datetime.now(UTC), uuid4()
    first = time_ordered_id(now, source)
    assert first == time_ordered_id(now, source)
    assert (first.version, first.variant) == (7, RFC_4122)
    assert first < time_ordered_id(now + timedelta(milliseconds=5), source)
    assert time_ordered_id(now) != time_ordered_id(now)


@pytest.mark.parametrize(
    ("values", "problem"),
    [
        ({}, "LANGSMITH_EXPORT needs LANGSMITH_API_KEY"),
        ({"langsmith_api_key": "lsv2_pt_0123456789"}, "personal token"),
        ({"langsmith_api_key": "lsv2_sk_1", "langsmith_region": "http://10.0.0.1"}, "REGION"),
        ({"langsmith_api_key": "lsv2_sk_1", "langsmith_project": "a/../b?c"}, "PROJECT"),
    ],
)
def test_a_wrong_export_stops_the_start(values, problem):
    with pytest.raises(ConfigurationError) as caught:
        load_settings(langsmith_export=True, **values)
    assert problem in str(caught.value)
    assert "0123456789" not in str(caught.value)


def test_the_export_is_off_whatever_the_sdk_would_do(monkeypatch):
    for name in ("LANGSMITH_TRACING", "LANGCHAIN_TRACING_V2"):
        monkeypatch.setenv(name, "true")
    monkeypatch.setenv("LANGSMITH_API_KEY", "lsv2_pt_0123456789")
    assert load_settings().langsmith_export is False
