"""Reads in ZAP the exchanges of the alerts of a scan, and stores them as it goes.

ZAP forgets everything right after, so `collect` tells whether it still has something to
say. A call that gets no answer is made again, and whatever was not read stays in ZAP for
another collection, which only reads what is missing.
"""

import asyncio
from collections.abc import Iterator
from time import monotonic

from app.core.logging import get_logger
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.enums import ZapCheckStatus
from app.integrations.zap.history import Exchange, exchange
from app.integrations.zap.instance import ZapLostError
from app.integrations.zap.passive import RaisedAlert
from app.modules.findings import evidence
from app.modules.findings.enums import ExchangeKind
from app.modules.findings.evidence import Example, Examples, Key, Row
from app.modules.scans.collection import Found
from app.modules.scans.execution import PATIENCE_SECONDS, Execution

logger = get_logger(__name__)

# The application of the user waits for the end of the scan. A thousand messages take seconds:
# only a ZAP that is very slow needs more.
MAX_SECONDS = 600
# What is stored is safe, and the scan gives a sign of life.
_SAVE_EVERY_SECONDS = 5
# Of one message.
_TRIES = 3
_WAIT_SECONDS = 2
_OTHER = {
    ExchangeKind.OBSERVED: ExchangeKind.ORIGINAL,
    ExchangeKind.ORIGINAL: ExchangeKind.OBSERVED,
}


class _UnfinishedError(Exception):
    """No time left, or no answer for too long."""


async def collect(run: Execution, found: Found) -> bool:
    """False: some exchanges are still only in ZAP. The alerts must be stored before."""
    collection = _Collection(run, found)
    try:
        complete = await collection.read()
    except ZapLostError:
        raise
    except Exception as error:
        # ZAP must still be put back in order. Its text may quote a message.
        logger.error(
            "The exchanges could not be collected",
            event_type="findings.exchanges_error",
            scan_id=str(run.scan_id),
            error_type=type(error).__name__,
        )
        complete = False
    collection.tell(complete)
    return complete


class _Collection:
    def __init__(self, run: Execution, found: Found) -> None:
        self._run = run
        self._examples = Examples(found)
        # Read, and not stored yet.
        self._rows: list[Row] = []
        self._stored: set[Key] = set()
        # ZAP did not answer about them.
        self._unread: list[Example] = []
        # ZAP does not have them any more, or cannot read them.
        self._gone = 0
        self._started = self._saved = self._answered = monotonic()

    async def read(self) -> bool:
        kept = await self._in_database()
        finished = True
        try:
            for example in self._examples:
                if await self._read_example(example, kept):
                    self._examples.keep(example)
        except _UnfinishedError:
            finished = False
        await self._save()
        # Another example may have taken their place.
        finished = finished and not any(map(self._examples.wants, self._unread))
        # The last check before ZAP forgets them: they are there, and as they were written.
        return finished and self._stored <= await self._in_database()

    async def _in_database(self) -> set[Key]:
        async with self._run.resources.database.sessions() as session:
            return await evidence.intact(session, self._run.scan_id)

    async def _read_example(self, example: Example, kept: set[Key]) -> bool:
        """Whether something of it is kept."""
        messages = dict(_messages(example.raised))
        stored = {kind for kind in messages if (example.alert_id, kind) in kept}
        if len(stored) == len(messages):
            return bool(stored)
        # Both again, even if one is stored: what is kept of each depends on the other.
        read: dict[ExchangeKind, Exchange] = {}
        for kind, message_id in messages.items():
            try:
                answer = await self._ask(message_id)
            except ZapError as error:
                if not error.may_pass:
                    raise
                self._unread.append(example)
                continue
            if answer is None:
                self._gone += 1
            else:
                read[kind] = answer
        run = self._run
        rows = [
            evidence.row_of(example, kind, one, run.perimeter, run.secrets, read.get(_OTHER[kind]))
            for kind, one in read.items()
        ]
        new = [row for row in rows if row is not None]
        self._rows += new
        return bool(new or stored)

    async def _ask(self, message_id: int) -> Exchange | None:
        """None: ZAP will never give it. Fails when it does not answer."""
        for tries in range(1, _TRIES + 1):
            await self._go_on()
            try:
                read = await exchange(self._run.zap, message_id)
            except ZapError as error:
                if error.status is ZapCheckStatus.AUTHENTICATION_FAILED:
                    raise
                silent = error.may_pass and not isinstance(error, ZapCallError)
                if silent and tries == _TRIES:
                    raise
                if not silent:
                    self._answered = monotonic()
                if not error.may_pass:
                    return None
                self._run.asks_again("ZAP", error.message)
                await asyncio.sleep(_WAIT_SECONDS)
            else:
                self._answered = monotonic()
                return read
        # It answers, and fails on this one.
        return None

    async def _go_on(self) -> None:
        now = monotonic()
        if now - self._started > MAX_SECONDS or now - self._answered > PATIENCE_SECONDS:
            raise _UnfinishedError
        if now - self._saved > _SAVE_EVERY_SECONDS:
            await self._save()

    async def _save(self) -> None:
        if self._rows:
            async with self._run.resources.database.sessions.begin() as session:
                stored = await evidence.store(session, self._rows)
            self._stored |= stored
            self._rows.clear()
        await self._run.show()
        self._saved = monotonic()

    def tell(self, complete: bool) -> None:
        tell = logger.info if complete else logger.warning
        tell(
            "Exchanges collected",
            event_type="findings.exchanges_collected",
            scan_id=str(self._run.scan_id),
            complete=complete,
            exchanges=len(self._stored),
            gone=self._gone,
            unread=len(self._unread),
            seconds=round(monotonic() - self._started, 1),
        )


def _messages(alert: RaisedAlert) -> Iterator[tuple[ExchangeKind, int]]:
    if alert.message_id is None:
        return
    yield ExchangeKind.OBSERVED, alert.message_id
    # A passive rule starts from what it observes.
    if alert.source_message_id not in (None, alert.message_id):
        yield ExchangeKind.ORIGINAL, alert.source_message_id
