"""The only way for a workflow to use a tool."""

import asyncio
import json
import time
from collections.abc import Mapping
from dataclasses import dataclass, replace
from traceback import extract_tb
from typing import Any, Self, cast
from uuid import UUID

from pydantic import ValidationError
from pydantic_core import PydanticSerializationError
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.database import Database
from app.core.exceptions import AppError, ErrorCode
from app.core.logging import get_logger
from app.core.redaction import redact_data
from app.modules.agent_harness.lifecycle import RunStoppedError, require_running
from app.modules.agent_harness.tables import AgentRun
from app.modules.tools.catalog import REGISTRY
from app.modules.tools.contracts import (
    Run,
    Services,
    Tool,
    ToolModel,
    ToolPermission,
    ToolResult,
)
from app.modules.tools.errors import ToolError, ToolErrorCode
from app.modules.tools.registry import ToolsRegistry
from app.modules.tracing.enums import SpanKind
from app.modules.tracing.recorder import span

logger = get_logger(__name__)

_QUERY_CANCELED = "57014"
# PostgreSQL refuses what the tool asks, such as a write: trying again changes nothing.
_REFUSED = ("22", "23", "25", "42")


@dataclass(slots=True)
class ToolGateway:
    """Runs the tools in the name of one run, within what its workflow declares.

    The run gives the project. The workflow gives the tools and the permissions, in its code.
    An argument, a skill or a model gives neither.
    """

    engine: AsyncEngine
    run: AgentRun
    allowed: frozenset[str]
    permissions: frozenset[ToolPermission]
    max_calls: int
    registry: ToolsRegistry
    # Without them, a tool only reads the database.
    services: Services | None = None
    calls: int = 0

    @classmethod
    def of(
        cls,
        database: Database,
        run: AgentRun,
        allowed: frozenset[str],
        permissions: frozenset[ToolPermission],
        max_calls: int,
        services: Services | None = None,
    ) -> Self:
        # It shares the connections of the application, which are writable again when they go back.
        engine = database.engine.execution_options(postgresql_readonly=True)
        return cls(engine, run, allowed, permissions, max_calls, REGISTRY, services)

    def count(self, name: str) -> None:
        """One more use of a tool, or of a document: a run has a single budget for both."""
        if self.calls >= self.max_calls:
            raise ToolError(
                ToolErrorCode.TOOL_CALL_LIMIT_REACHED, f"Tool '{name}' is one call too many."
            )
        self.calls += 1

    async def call[I: ToolModel, O: ToolModel](
        self, tool: Tool[I, O], arguments: Mapping[str, object] | None = None
    ) -> ToolResult[O]:
        """`arguments` are plain JSON values, as in the state of a workflow."""
        started = time.monotonic()
        size, problem = None, None
        try:
            with span(
                SpanKind.TOOL,
                tool.name,
                version=tool.version,
                classification=tool.classification,
            ) as use:
                data, size = await self._call(tool, arguments or {}, use.reference)
                use.details |= _told(tool, data, size)
        except BaseException as error:
            # Also a cancellation, which is not a failure of the tool.
            problem = error.code if isinstance(error, ToolError) else type(error).__name__
            raise
        finally:
            logger.info(
                "Tool called",
                event_type="agent.tool_called",
                tool=tool.name,
                tool_version=tool.version,
                classification=tool.classification.value,
                output_bytes=size,
                problem=problem,
                duration_ms=round((time.monotonic() - started) * 1000),
            )
        return ToolResult(tool.name, data, tool.classification, str(tool.version))

    async def _call[I: ToolModel, O: ToolModel](
        self, tool: Tool[I, O], arguments: Mapping[str, object], span_id: UUID | None
    ) -> tuple[O, int]:
        project_id = self.run.project_id
        if self.registry.get(tool.name) is not tool:
            raise _error(ToolErrorCode.TOOL_NOT_FOUND, tool, "is not the registered one")
        if tool.name not in self.allowed or tool.permission not in self.permissions:
            raise _error(ToolErrorCode.TOOL_NOT_ALLOWED, tool, "is not given to this workflow")
        if project_id is None:
            raise _error(ToolErrorCode.TOOL_NOT_ALLOWED, tool, "needs a run of a project")
        self.count(tool.name)
        try:
            checked = tool.input.model_validate_json(json.dumps(dict(arguments)))
        except (TypeError, ValueError):
            raise _error(ToolErrorCode.TOOL_INVALID_INPUT, tool, "refuses its arguments") from None

        deadline = asyncio.timeout(tool.timeout_seconds)
        try:
            async with deadline:
                work = tool.run
                if tool.prepare and self.services:
                    # Not for a run that is cancelled: a model may have to be paid.
                    async with self.engine.connect() as connection, AsyncSession(connection) as s:
                        await require_running(s, self.run)
                    origin = replace(self.services.origin, span_id=span_id)
                    work = await tool.prepare(replace(self.services, origin=origin), checked)
                answer = await self._read(work, project_id, checked)
        except Exception as error:
            if deadline.expired():
                raise _error(ToolErrorCode.TOOL_TIMEOUT, tool, "did not end in time") from None
            raise _failure(tool, error) from None
        return _checked(tool, answer)

    async def _read[I: ToolModel, O: ToolModel](
        self, work: Run[I, O], project_id: UUID, arguments: I
    ) -> O:
        async with (
            # The transaction is ours: a tool that commits does not start another one. After
            # a first query, PostgreSQL refuses to make it writable.
            self.engine.begin() as connection,
            AsyncSession(connection, join_transaction_mode="rollback_only") as session,
        ):
            await require_running(session, self.run)
            return await work(session, project_id, arguments)


def _told[I: ToolModel, O: ToolModel](tool: Tool[I, O], data: O, size: int) -> dict[str, object]:
    """For the trace: how much it returned, and which public documents. Never a value."""
    items = getattr(data, "items", None)
    return {
        "output_bytes": size,
        "results": len(cast("list[object]", items)) if isinstance(items, list) else None,
        "sources": list(tool.sources(data)) if tool.sources else [],
    }


def _failure(tool: Tool[Any, Any], error: Exception) -> Exception:
    """What to raise instead. The original message may quote a value."""
    # A lost database is not the tool either: the harness delivers the run again.
    if isinstance(error, (RunStoppedError, ToolError, ConnectionError)):
        return error
    if isinstance(error, AppError) and error.code is ErrorCode.NOT_FOUND:
        return _error(ToolErrorCode.TOOL_RESOURCE_NOT_FOUND, tool, "found nothing in this project")
    if isinstance(error, ValidationError):
        return _error(ToolErrorCode.TOOL_INVALID_OUTPUT, tool, "read something unexpected")
    if isinstance(error, DBAPIError):
        state = str(getattr(error.orig, "sqlstate", None) or "")
        if state == _QUERY_CANCELED:
            return _error(ToolErrorCode.TOOL_TIMEOUT, tool, "did not end in time")
        if not state.startswith(_REFUSED):
            return error
    place = extract_tb(error.__traceback__)[-1]
    logger.error(
        "Tool failed",
        event_type="agent.tool_failed",
        tool=tool.name,
        error_type=type(error).__name__,
        error_at=f"{place.name}:{place.lineno}",
    )
    return _error(ToolErrorCode.TOOL_FAILED, tool, "failed")


def _checked[I: ToolModel, O: ToolModel](tool: Tool[I, O], answer: O) -> tuple[O, int]:
    """The answer without its secrets, checked again as if somebody else had sent it."""
    try:
        if type(answer) is not tool.output:
            raise TypeError
        # The findings are masked when they are stored. This one does not depend on it.
        told = json.dumps(redact_data(answer.model_dump(mode="json", warnings=False)))
        size = len(told)
        if size > tool.max_output_bytes:
            # Never cut: half of a result would pass for a whole one.
            raise _error(ToolErrorCode.TOOL_OUTPUT_TOO_LARGE, tool, "returns too much")
        return tool.output.model_validate_json(told), size
    except (TypeError, ValueError, PydanticSerializationError):
        raise _error(
            ToolErrorCode.TOOL_INVALID_OUTPUT, tool, "returns something unexpected"
        ) from None


def _error(code: ToolErrorCode, tool: Tool[Any, Any], reason: str) -> ToolError:
    return ToolError(code, f"Tool '{tool.name}' {reason}.")
