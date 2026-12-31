"""Records what happens in one execution, in memory. `store.py` writes it.

A gateway opens a span around what it does. Outside an execution, nothing is recorded.
"""

import re
import time
from asyncio import CancelledError
from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID, uuid4

from langgraph.config import get_config
from langgraph.runtime import get_runtime

from app.ai.errors import LlmError
from app.modules.agent_harness.errors import RunStoppedError
from app.modules.tracing.enums import SpanKind, TraceStatus

# Far above what the limits of a run allow: only a mistake gets there.
MAX_SPANS = 500
_NAME = re.compile(r"[A-Za-z_][\w.-]{0,99}")
_CODE = re.compile(r"[A-Za-z_]\w{0,59}")


def time_ordered_id(at: datetime, source: UUID | None = None) -> UUID:
    """A UUID version 7. The same time and the same source always give the same one."""
    value = bytearray((source or uuid4()).bytes)
    value[:6] = int(at.timestamp() * 1000).to_bytes(6)
    value[6] = 0x70 | value[6] & 0x0F
    value[8] = 0x80 | value[8] & 0x3F
    return UUID(bytes=bytes(value))


def error_code(error: BaseException) -> str:
    """A code, or the name of a class. The message may quote anything."""
    if isinstance(error, LlmError):
        return f"LLM_{error.code}"
    code = getattr(error, "code", None)
    told = str(code) if isinstance(code, StrEnum) else type(error).__name__
    return told if _CODE.fullmatch(told) else "UNKNOWN"


@dataclass(slots=True, eq=False)
class Span:
    kind: SpanKind
    name: str
    parent_id: UUID | None = None
    # See `contracts.py`, which refuses any other one.
    details: dict[str, object] = field(default_factory=dict[str, object])
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    status: TraceStatus = TraceStatus.RUNNING
    error_code: str | None = None
    duration_ms: int = 0
    # False: outside an execution, or over the limit.
    recorded: bool = False
    id: UUID = field(init=False)
    _clock: float = field(init=False, default_factory=time.monotonic)

    def __post_init__(self) -> None:
        self.id = time_ordered_id(self.started_at)
        # Names come from the code. This one does not depend on it.
        if not _NAME.fullmatch(self.name):
            self.name = "unnamed"

    @property
    def reference(self) -> UUID | None:
        """For the usage log."""
        return self.id if self.recorded else None

    def end(self, status: TraceStatus, code: str | None = None) -> None:
        self.status, self.error_code = status, code
        self.duration_ms = round((time.monotonic() - self._clock) * 1000)


@dataclass(slots=True)
class Recorder:
    trace_id: UUID
    max_spans: int
    dropped: int = 0
    _count: int = 0
    _open: dict[UUID, Span] = field(default_factory=dict[UUID, Span])
    _ended: list[Span] = field(default_factory=list[Span])
    # By the identifier that LangGraph gives to the execution of a node.
    _steps: dict[str, Span] = field(default_factory=dict[str, Span])

    def add(self, span: Span) -> None:
        # The parent is always added first: what is recorded has its parents.
        if self._count >= self.max_spans:
            self.dropped += 1
            return
        self._count += 1
        span.recorded = True
        self._open[span.id] = span

    def end(self, span: Span, status: TraceStatus, code: str | None = None) -> None:
        span.end(status, code)
        if self._open.pop(span.id, None):
            self._ended.append(span)

    def start_step(self, task_id: str, name: str) -> Span:
        """LangGraph announces a node while it runs: the node may come first."""
        step = self._steps.get(task_id)
        if step is None:
            step = self._steps[task_id] = Span(SpanKind.STEP, name)
            self.add(step)
        return step

    def end_step(self, task_id: str, question: str | None) -> None:
        """`question`: the kind of the one that it asks to a person."""
        step = self._steps.pop(task_id, None)
        if step is None:
            return
        if question:
            self.ask(question, step.id)
        self.end(step, TraceStatus.INTERRUPTED if question else TraceStatus.SUCCEEDED)

    def ask(self, question: str, step_id: UUID | None = None) -> None:
        """A person is asked, and the execution stops there."""
        asked = Span(SpanKind.REVIEW, question, step_id)
        self.add(asked)
        self.end(asked, TraceStatus.INTERRUPTED)

    def close(self, status: TraceStatus, code: str | None) -> None:
        """What was still open ended with the execution."""
        for span in list(self._open.values()):
            self.end(span, status, code)

    def take(self) -> list[Span]:
        ended, self._ended = self._ended, []
        return ended


_recorder: ContextVar[Recorder | None] = ContextVar("agent_recorder", default=None)
_parent: ContextVar[Span | None] = ContextVar("agent_span", default=None)


@contextmanager
def recording(recorder: Recorder) -> Generator[None]:
    token = _recorder.set(recorder)
    try:
        yield
    finally:
        _recorder.reset(token)


def _step(recorder: Recorder) -> Span | None:
    """Of the node that is running."""
    try:
        name = get_config().get("metadata", {}).get("langgraph_node")
        execution = get_runtime().execution_info
    except RuntimeError:
        return None
    return recorder.start_step(execution.task_id, str(name)) if execution else None


def tell(**details: object) -> None:
    """About the step that is running."""
    recorder = _recorder.get()
    if recorder and (step := _step(recorder)):
        step.details |= details


@contextmanager
def span(kind: SpanKind, name: str, **details: object) -> Generator[Span]:
    """Its details may grow until it ends."""
    recorder = _recorder.get()
    parent = _parent.get() or (_step(recorder) if recorder else None)
    current = Span(kind, name, parent.id if parent else None, details)
    if recorder is None:
        yield current
        return
    recorder.add(current)
    token = _parent.set(current)
    try:
        yield current
    except (CancelledError, RunStoppedError):
        # Nobody failed: the run is over.
        recorder.end(current, TraceStatus.CANCELLED)
        raise
    except BaseException as error:
        recorder.end(current, TraceStatus.FAILED, error_code(error))
        raise
    else:
        recorder.end(current, TraceStatus.SUCCEEDED)
    finally:
        _parent.reset(token)
