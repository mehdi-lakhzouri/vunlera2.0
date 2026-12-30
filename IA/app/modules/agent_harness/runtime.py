"""Runs a workflow, from its start or from its last checkpoint. Called by the worker only."""

import asyncio
import time
from collections.abc import AsyncGenerator, Awaitable, Callable, Mapping, Sequence
from contextlib import aclosing
from dataclasses import dataclass, field
from traceback import extract_tb
from typing import Any, cast
from uuid import UUID

import psycopg
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.errors import GraphRecursionError
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command, StateSnapshot
from langsmith import tracing_context  # pyright: ignore[reportUnknownVariableType]
from pydantic import ValidationError
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from structlog.contextvars import bound_contextvars

from app.ai.errors import LlmError
from app.ai.service import LlmService, Origin
from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.modules.agent_harness import lifecycle
from app.modules.agent_harness.checkpoints import open_saver
from app.modules.agent_harness.enums import RunError, RunStatus
from app.modules.agent_harness.lifecycle import RunStoppedError
from app.modules.agent_harness.model_gateway import ModelGateway
from app.modules.agent_harness.tables import AgentRun
from app.modules.agent_harness.workflow import AgentContext, Limits, Workflow
from app.modules.agent_harness.workflows import find_workflow
from app.modules.mcp.errors import McpError
from app.modules.mcp.gateway import DocumentGateway
from app.modules.memory import service as memory
from app.modules.memory.schemas import NewMemory
from app.modules.skills.errors import SkillError
from app.modules.tools.contracts import Services
from app.modules.tools.errors import ToolError
from app.modules.tools.gateway import ToolGateway
from app.modules.tracing import store as traces
from app.modules.tracing.enums import SpanKind, TraceError, TraceStatus
from app.modules.tracing.recorder import Recorder, recording, span

logger = get_logger(__name__)

# The run is not the cause: another delivery goes on from the last checkpoint.
DATABASE_ERRORS = (psycopg.OperationalError, DBAPIError, ConnectionError)


@dataclass(frozen=True, slots=True)
class _End:
    status: RunStatus
    values: dict[str, Any] = field(default_factory=dict[str, Any])
    # For the next runs. Only a run that completes leaves some.
    memories: Sequence[NewMemory] = ()
    # Of the workflow. Also when it waits for a person.
    record: Callable[[AsyncSession, AgentRun], Awaitable[None]] | None = None


_TRACED = {
    RunStatus.COMPLETED: TraceStatus.SUCCEEDED,
    RunStatus.WAITING_FOR_REVIEW: TraceStatus.INTERRUPTED,
    RunStatus.CANCELLED: TraceStatus.CANCELLED,
}


async def run_agent(resources: Resources, run_id: UUID) -> None:
    """Delivered twice, it does nothing the second time, unless the first worker died."""
    async with open_saver(resources.settings, run_id) as saver:
        if saver is None:
            logger.info("Already running", event_type="agent.duplicate", run_id=str(run_id))
            return
        async with resources.database.sessions.begin() as session:
            run = await lifecycle.claim(session, run_id)
            await traces.abandon(session, run_id, resources.settings)
            recorder = await traces.start(session, run, resources.settings) if run else None
        if run is None or recorder is None:
            return
        with bound_contextvars(
            run_id=str(run.id),
            thread_id=str(run.thread_id),
            workflow=run.workflow,
            workflow_version=run.workflow_version,
            trace_id=str(recorder.trace_id),
        ):
            await _run(resources, saver, run, recorder)


async def _run(
    resources: Resources, saver: AsyncPostgresSaver, run: AgentRun, recorder: Recorder
) -> None:
    logger.info("Agent run started", event_type="agent.started", attempt=run.attempts)
    started = time.monotonic()
    try:
        with recording(recorder):
            end = await _outcome(resources, saver, run, recorder)
    except RunStoppedError:
        end = _End(RunStatus.CANCELLED)
    except DATABASE_ERRORS:
        await _give_up(resources, recorder)
        raise
    code = end.values.get("error_code")
    async with resources.database.sessions.begin() as session:
        mine = AgentRun.attempts == run.attempts
        kept = await lifecycle.move(session, end.status, AgentRun.id == run.id, mine, **end.values)
        if kept:
            if end.record:
                await end.record(session, kept[0])
            await memory.keep(session, kept[0], end.memories)
        else:
            # Cancelled meanwhile: what was written since then goes too.
            await lifecycle.forget_orphans(session)
        status = _TRACED.get(end.status, TraceStatus.FAILED) if kept else TraceStatus.CANCELLED
        failure = (code or TraceError.TIMEOUT) if status is TraceStatus.FAILED else None
        await traces.finish(session, recorder, status, failure, resources.settings)
    logger.info(
        "Agent run stopped",
        event_type="agent.stopped",
        status=end.status.value,
        kept=bool(kept),
        error_code=code,
        duration_ms=_elapsed_ms(started),
    )


async def _give_up(resources: Resources, recorder: Recorder) -> None:
    """The database may be back already. Otherwise, the next worker ends this trace."""
    try:
        async with resources.database.sessions.begin() as session:
            failed, lost = TraceStatus.FAILED, TraceError.DATABASE_LOST
            await traces.finish(session, recorder, failed, lost, resources.settings)
    except DATABASE_ERRORS as error:
        logger.warning(
            "Trace not ended", event_type="agent.trace_lost", error_type=type(error).__name__
        )


async def _outcome(
    resources: Resources, saver: AsyncPostgresSaver, run: AgentRun, recorder: Recorder
) -> _End:
    workflow = find_workflow(run.workflow, resources.settings)
    if workflow is None or workflow.version != run.workflow_version:
        return _failed(RunError.WORKFLOW_CHANGED)
    deadline = asyncio.timeout(workflow.limits_in(resources.settings).seconds)
    try:
        # LangChain would send the states to LangSmith if a variable of the machine asked for it.
        with tracing_context(enabled=False):
            async with deadline:
                return await _advance(resources, saver, run, workflow, recorder)
    except Exception as error:
        if isinstance(error, RunStoppedError):
            raise
        if deadline.expired():
            return _End(RunStatus.TIMEOUT)
        if isinstance(error, DATABASE_ERRORS):
            raise
        return _failed(_error_code(error))


async def _advance(
    resources: Resources,
    saver: AsyncPostgresSaver,
    run: AgentRun,
    workflow: Workflow,
    recorder: Recorder,
) -> _End:
    graph = workflow.build().compile(checkpointer=saver)
    before = await _read(graph, run)
    entry: Any = None  # Goes on after the last checkpoint.
    if before.created_at is None:
        entry = run.parameters
    elif question := _question(before):
        if run.answer is None or run.review is None or run.review["id"] != question["id"]:
            # The worker that asked it died before it could tell: no step runs again.
            recorder.ask(question["kind"])
            return _waiting(question, workflow, before.values)
        await _trace_answer(resources, run, question["kind"])
        entry = Command[Any](resume={question["id"]: run.answer})
    if before.created_at is None or before.next:
        await _follow(resources, graph, run, workflow, entry, recorder)

    after = await _read(graph, run)
    if question := _question(after):
        return _waiting(question, workflow, after.values)
    found = {name: after.values.get(name) for name in workflow.result.model_fields}
    result = workflow.result.model_validate(found)
    return _End(
        RunStatus.COMPLETED,
        {"result": result.model_dump(mode="json", by_alias=True)},
        workflow.memories(after.values) if workflow.memories else (),
        _record(workflow, after.values),
    )


def _record(
    workflow: Workflow, values: Mapping[str, Any]
) -> Callable[[AsyncSession, AgentRun], Awaitable[None]] | None:
    if (record := workflow.record) is None:
        return None
    return lambda session, run: record(session, run, values)


async def _trace_answer(resources: Resources, run: AgentRun, kind: str) -> None:
    """That a person answered, and after how long. Never what."""
    async with resources.database.sessions() as session:
        asked = await traces.asked_at(session, run.id)
    waited = max(0, round((lifecycle.utc_now() - asked).total_seconds())) if asked else None
    with span(SpanKind.REVIEW, kind, waited_seconds=waited):
        pass


async def _follow(
    resources: Resources,
    graph: CompiledStateGraph[Any, AgentContext, Any, Any],
    run: AgentRun,
    workflow: Workflow,
    entry: Any,
    recorder: Recorder,
) -> None:
    """Runs the nodes until the end, a question or a limit."""
    settings = resources.settings
    limits = workflow.limits_in(settings)
    llm = LlmService(resources.database, CredentialCipher(settings.credential_encryption_key))
    config = _config(run)
    # LangGraph counts from zero each time it resumes: `_check` counts from the start.
    config["recursion_limit"] = limits.steps
    tools = ToolGateway.of(
        resources.database,
        run,
        workflow.tools,
        workflow.permissions,
        settings.agent_max_tool_calls,
        Services(resources, llm, Origin(project_id=run.project_id, user_id=run.requested_by)),
    )
    updates = graph.astream(
        entry,
        config,
        context=AgentContext(
            model=ModelGateway.of(llm, run, settings, limits.llm_calls, limits.output_tokens),
            tools=tools,
            documents=DocumentGateway.of(
                resources.database, run, workflow.documents, settings, tools
            ),
        ),
        # A checkpoint is announced before the nodes that follow it start.
        stream_mode=["checkpoints", "updates", "tasks"],
        # Each step is written before the next one starts: a crash repeats one step at most.
        durability="sync",
    )
    started = time.monotonic()
    stream = cast("AsyncGenerator[tuple[str, dict[str, Any]]]", updates)
    async with aclosing(stream) as events:
        async for mode, event in events:
            if mode == "tasks":
                trace_step(recorder, event)
                continue
            if mode == "checkpoints":
                await traces.flush(resources.database, recorder)
                await _check(resources, run, limits, event)
                started = time.monotonic()
                continue
            logger.info(
                "Agent step ended",
                event_type="agent.step",
                node_name=", ".join(event),
                duration_ms=_elapsed_ms(started),
            )


def trace_step(recorder: Recorder, task: dict[str, Any]) -> None:
    """The event also holds the state, the answers and the error: they stay here."""
    if "triggers" in task:
        recorder.start_step(task["id"], task["name"])
    elif task["error"] is None:
        # Otherwise the run is over, and ends the step with it.
        asked = task["interrupts"]
        recorder.end_step(task["id"], str(asked[0]["value"]["kind"]) if asked else None)


async def _check(
    resources: Resources, run: AgentRun, limits: Limits, checkpoint: dict[str, Any]
) -> None:
    """May the next step start?"""
    if not checkpoint["next"]:
        return
    if checkpoint["metadata"]["step"] >= limits.steps:
        raise GraphRecursionError
    async with resources.database.sessions() as session:
        await lifecycle.require_running(session, run)


def _config(run: AgentRun) -> RunnableConfig:
    return {"configurable": {"thread_id": str(run.thread_id)}}


async def _read(
    graph: CompiledStateGraph[Any, AgentContext, Any, Any], run: AgentRun
) -> StateSnapshot:
    return await graph.aget_state(_config(run))


def _question(snapshot: StateSnapshot) -> dict[str, Any] | None:
    """The first one that waits: a person answers one question at a time."""
    if not snapshot.interrupts:
        return None
    question = snapshot.interrupts[0]
    details = {name: value for name, value in question.value.items() if name != "kind"}
    return {"id": question.id, "kind": question.value["kind"], "details": details}


def _error_code(error: Exception) -> str:
    if isinstance(error, LlmError):
        return f"LLM_{error.code}"
    if isinstance(error, SkillError):
        logger.error("Skill refused", event_type="agent.skill_refused", reason=error.message)
        return error.code
    if isinstance(error, (ToolError, McpError)):
        logger.warning("Tool refused", event_type="agent.tool_refused", reason=error.message)
        return error.code
    if isinstance(error, GraphRecursionError):
        return RunError.STEP_LIMIT
    if isinstance(error, ValidationError):
        # The state, the answer of the person or the result.
        return RunError.INVALID_RESULT
    # The message may quote a document: only its type and its place.
    place = extract_tb(error.__traceback__)[-1]
    logger.error(
        "Agent run failed",
        event_type="agent.failed",
        error_type=type(error).__name__,
        error_at=f"{place.name}:{place.lineno}",
    )
    return RunError.INTERNAL


def _failed(error: str) -> _End:
    return _End(RunStatus.FAILED, {"error_code": error})


def _waiting(question: dict[str, Any], workflow: Workflow, values: Mapping[str, Any]) -> _End:
    return _End(
        RunStatus.WAITING_FOR_REVIEW,
        {"review": question, "answer": None},
        record=_record(workflow, values),
    )


def _elapsed_ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)
