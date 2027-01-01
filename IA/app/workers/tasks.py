import asyncio
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

from billiard.exceptions import WorkerLostError
from celery import signals

from app.core.config import get_settings
from app.core.context import get_context
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap import add_ons
from app.modules.agent_harness import lifecycle as agent_lifecycle
from app.modules.agent_harness import runtime as agent_runtime
from app.modules.agent_harness.workflows import longest_run
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS, RUN_SECONDS, run_test
from app.modules.knowledge import sync as knowledge
from app.modules.scans import recovery
from app.modules.scans import runner as scans_runner
from app.modules.scans.lifecycle import SILENT_SECONDS
from app.modules.tracing import export as telemetry
from app.modules.tracing import store as agent_traces
from app.workers.celery_app import TransientTaskError, celery_app
from app.workers.config import DEFAULT_QUEUE, LONGEST_TASK_SECONDS, TELEMETRY_QUEUE

logger = get_logger(__name__)

_AGENT_SECONDS = longest_run(get_settings())
# A scan that could not write its end counts as lost by then.
_ZAP_RECOVERY_SECONDS = SILENT_SECONDS + 10
# PostgreSQL has freed the lock of a dead worker by then.
_AGENT_RECOVERY_SECONDS = 15


@celery_app.task(name="system.ping")
def ping() -> dict[str, str | None]:
    """Proves that the broker, a worker and the result backend work together."""
    context = get_context()
    return {"status": "ok", "correlationId": context.correlation_id if context else None}


@celery_app.task(
    name="auth_profiles.test",
    ignore_result=True,
    # Its own limits come first: these are for a test that does not respect them.
    soft_time_limit=RUN_SECONDS + 60,
    time_limit=LOST_AFTER_SECONDS,
)
def run_authentication_test(test_id: str) -> None:
    """The broker only carries the identifier: the rest stays in the database."""
    _run(lambda resources: run_test(resources, UUID(test_id)))


@celery_app.task(
    name="scans.run",
    ignore_result=True,
    # The scan stops by itself long before: see its own limits.
    soft_time_limit=LONGEST_TASK_SECONDS - 60,
    time_limit=LONGEST_TASK_SECONDS,
)
def run_scan(scan_id: str) -> None:
    """Delivered twice, it does nothing the second time: a scan runs once."""
    clean: list[bool] = []

    async def scan(resources: Resources) -> None:
        clean.append(await scans_runner.run_scan(resources, UUID(scan_id)))

    try:
        _run(scan)
    finally:
        if clean != [True]:
            _ask_for_a_recovery()


@celery_app.task(
    name="zap.recover",
    ignore_result=True,
    soft_time_limit=recovery.LONGEST_SECONDS,
    time_limit=recovery.LONGEST_SECONDS + 60,
    # ZAP may not answer for a while: again after minutes, for about two hours.
    max_retries=12,
    retry_backoff=60,
    retry_backoff_max=900,
)
def recover_zap() -> None:
    """Does nothing when no scan was abandoned. Comes back while ZAP is not in order."""
    clean: list[bool] = []

    async def recover(resources: Resources) -> None:
        clean.append(await recovery.recover_zap(resources))

    try:
        _run(recover)
    except agent_runtime.DATABASE_ERRORS as error:
        raise TransientTaskError(type(error).__name__) from None
    if clean != [True]:
        raise TransientTaskError("ZAP is not in order")


def _ask_for_a_recovery() -> None:
    """The next scan does the same first: a message that is lost loses nothing."""
    try:
        recover_zap.apply_async(countdown=_ZAP_RECOVERY_SECONDS, ignore_result=True, retry=False)
    except Exception as error:
        logger.warning(
            "Recovery not queued", event_type="zap.not_queued", error_type=type(error).__name__
        )


@celery_app.task(
    name="zap.install_add_ons",
    ignore_result=True,
    # It stops by itself before.
    soft_time_limit=add_ons.LONGEST_SECONDS + 60,
    time_limit=add_ons.LOST_AFTER_SECONDS,
)
def install_zap_add_ons(change_id: str) -> None:
    """Delivered twice, it does nothing the second time."""
    _run(lambda resources: add_ons.install(resources, UUID(change_id)))


@celery_app.task(
    name="agents.run",
    ignore_result=True,
    # The run stops by itself long before.
    soft_time_limit=_AGENT_SECONDS + 60,
    time_limit=_AGENT_SECONDS + 90,
)
def run_agent(run_id: str) -> None:
    """A run knows where it was, and how often it was tried."""
    _run_agents(lambda resources: agent_runtime.run_agent(resources, UUID(run_id)))
    _ask_for_an_export()


@celery_app.task(name="agents.recover", ignore_result=True)
def recover_agents() -> None:
    """Delivers again what a dead worker left. A run that is alive ignores it."""
    unfinished: list[UUID] = []

    async def read(resources: Resources) -> None:
        async with resources.database.sessions.begin() as session:
            unfinished.extend(await agent_lifecycle.recover(session))
            await agent_traces.recover(session, resources.settings)

    _run_agents(read)
    for run_id in unfinished:
        run_agent.apply_async(
            args=(str(run_id),), countdown=_AGENT_RECOVERY_SECONDS, ignore_result=True
        )


@celery_app.task(
    name="telemetry.export",
    ignore_result=True,
    soft_time_limit=120,
    time_limit=150,
)
def export_traces() -> None:
    """Sends what waits. Delivered twice, it finds nothing the second time."""
    left: list[bool] = []

    async def send(resources: Resources) -> None:
        left.append(await telemetry.export_pending(resources))

    try:
        _run(send)
    except (telemetry.ExportDelayedError, *agent_runtime.DATABASE_ERRORS) as error:
        raise TransientTaskError(type(error).__name__) from None
    if any(left):
        _ask_for_an_export()


def _ask_for_an_export() -> None:
    """The traces wait in PostgreSQL: a message that is lost loses nothing."""
    if not get_settings().langsmith_export:
        return
    try:
        export_traces.apply_async(ignore_result=True, retry=False, expires=3_600)
    except Exception as error:
        logger.warning(
            "Export not queued", event_type="telemetry.not_queued", error_type=type(error).__name__
        )


@celery_app.task(
    name="knowledge.sync",
    ignore_result=True,
    # It stops by itself before.
    soft_time_limit=knowledge.LONGEST_SECONDS + 60,
    time_limit=knowledge.LONGEST_SECONDS + 120,
)
def sync_knowledge(sync_id: str) -> None:
    """Delivered twice, it does nothing the second time."""
    _run(lambda resources: knowledge.run_sync(resources, UUID(sync_id)))


@signals.worker_ready.connect
def _after_a_restart(sender: Any = None, **_: Any) -> None:
    queues = sender.app.amqp.queues.consume_from if sender else {DEFAULT_QUEUE}
    if TELEMETRY_QUEUE in queues:
        _ask_for_an_export()
    if DEFAULT_QUEUE in queues:
        recover_zap.apply_async(ignore_result=True, retry=False)
        recover_agents.apply_async(ignore_result=True, retry=False)


@signals.task_failure.connect(sender=run_agent)
def _after_an_agent_crash(exception: BaseException, **_: Any) -> None:
    if isinstance(exception, WorkerLostError):
        recover_agents.apply_async(ignore_result=True, retry=False)


@signals.task_failure.connect(sender=run_scan)
def _after_a_crash(exception: BaseException, **_: Any) -> None:
    """The process of the scan was killed, and its worker goes on."""
    if isinstance(exception, WorkerLostError):
        recover_zap.apply_async(ignore_result=True, retry=False)


def _run_agents(job: Callable[[Resources], Awaitable[None]]) -> None:
    """Retried when the database is lost, and then only."""
    try:
        _run(job)
    except agent_runtime.DATABASE_ERRORS as error:
        raise TransientTaskError(type(error).__name__) from None


def _run(job: Callable[[Resources], Awaitable[None]]) -> None:
    async def run() -> None:
        # Connections belong to an event loop, and each task has its own.
        resources = Resources.create(get_settings())
        try:
            await job(resources)
        finally:
            await resources.close()

    # The driver of the checkpoints refuses the default loop of Windows. This one is already
    # the default everywhere else.
    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)
