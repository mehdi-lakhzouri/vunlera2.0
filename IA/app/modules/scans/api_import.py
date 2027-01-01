"""What a scan does with the description of an API. It is read and filtered before ZAP is set,
so that a wrong one ends the scan at once. Then ZAP calls its operations.
"""

import asyncio
from collections.abc import Coroutine
from contextlib import suppress
from typing import Any

from app.core.logging import get_logger
from app.integrations.zap.api_imports import ApiImporter
from app.integrations.zap.authentication import Exchange
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.session import unreadable
from app.modules.scans import api_description
from app.modules.scans.api_description import MAX_AT_ONCE, DescriptionError
from app.modules.scans.checks import stored_description
from app.modules.scans.collection import check_origins
from app.modules.scans.configuration import ApiImport
from app.modules.scans.enums import ApiFormat, ScanError, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.schemas import ScanApiImport

logger = get_logger(__name__)

_POLL_SECONDS = 2.0


def _failed(run: Execution, problem: str) -> StopScanError:
    found = run.summary.api_import or ScanApiImport(operations=0, left_out=None, requests=0)
    run.counted(api_import=found.model_copy(update={"problem": problem}))
    return StopScanError(ScanError.API_IMPORT_FAILED)


# Before the scan


async def read(run: Execution) -> None:
    """To call outside any context, before ZAP refuses anything."""
    chosen = run.configuration.api_import
    if chosen is None or chosen.format is ApiFormat.GRAPHQL:
        return
    if not await run.client.supports_file_transfer():
        raise _failed(
            run, "ZAP does not accept files. An administrator must turn on its file transfer."
        )
    try:
        content = await (_at_address(run, chosen) if chosen.address else _in_file(run, chosen))
        selection = await asyncio.to_thread(
            api_description.select,
            chosen.format,
            content,
            run.configuration.scope,
            allow_writes=chosen.allow_writes,
        )
    except DescriptionError as error:
        raise _failed(run, f"The description {error}.") from None
    left_out = len(selection.operations) - selection.kept
    run.counted(api_import=ScanApiImport(operations=selection.kept, left_out=left_out, requests=0))
    if not selection.parts:
        raise _failed(run, "No operation of the description may be called.")
    run.api_parts = selection.parts


async def _in_file(run: Execution, chosen: ApiImport) -> str:
    async with run.resources.database.sessions() as session:
        row = await stored_description(session, chosen)
    if row is None:
        raise StopScanError(ScanError.CONFIGURATION_ALTERED)
    return row.content


async def _at_address(run: Execution, chosen: ApiImport) -> str:
    """ZAP asks for it as anybody, without following a redirection."""
    try:
        answer = await run.zap.action(
            "core", "accessUrl", url=chosen.address or "", followRedirects="false"
        )
    except ZapCallError:
        raise DescriptionError("cannot be reached") from None
    try:
        page = Exchange.model_validate(answer["accessUrl"][0])
    except (KeyError, IndexError, TypeError, ValueError):
        raise unreadable() from None
    if page.status != 200:
        raise DescriptionError(f"is not at this address: the status is {page.status}")
    return await asyncio.to_thread(api_description.read, chosen.format, page.response_body)


# During the scan


async def call_api(run: Execution) -> None:
    """After the browsers: a user who is already signed in would change what they explore."""
    chosen, visitor = run.configuration.api_import, run.visitor
    if chosen is None:
        return
    if visitor is None:
        raise StopScanError(ScanError.INTERNAL_ERROR)
    await run.enter(ScanStep.API_IMPORT)
    importer, zap = ApiImporter(run.client), run.zap
    known = {str(url) for url in await zap.items("core", "urls", baseurl="")}
    before, context = await zap.count_exchanges(), await _included(run)
    # The parts of the description. GraphQL has none.
    parts, refused = run.api_parts or [""], 0
    try:
        for done, part in enumerate(parts):
            match chosen.format:
                case ApiFormat.OPENAPI:
                    work = importer.openapi(part, visitor)
                case ApiFormat.SOAP:
                    work = importer.soap(part, MAX_AT_ONCE)
                case ApiFormat.GRAPHQL:
                    work = importer.graphql(chosen.address or "", MAX_AT_ONCE)
            progress = round(100 * done / len(parts)) if len(parts) > 1 else None
            refused += not await _to_its_end(run, work, progress)
            _count(run, await zap.count_exchanges(), before)
            check_origins(run, await zap.items("core", "sites"))
            if await _included(run) != context:
                raise StopScanError(ScanError.OUT_OF_SCOPE)
    finally:
        if chosen.format is not ApiFormat.GRAPHQL:
            with suppress(ZapError):
                await importer.forget()
    if run.summary.messages == before:
        raise _failed(run, _NOTHING[chosen.format])
    if refused:
        run.warn(ScanWarning.API_PARTLY_IMPORTED)
    run.imported = [
        url for url in map(str, await zap.items("core", "urls", baseurl="")) if url not in known
    ]


_NOTHING = {
    ApiFormat.OPENAPI: "ZAP could not read the description.",
    ApiFormat.SOAP: "ZAP could not read the description.",
    ApiFormat.GRAPHQL: "ZAP could not read the schema: the API may not allow introspection.",
}


async def _included(run: Execution) -> list[Any]:
    """ZAP adds to its context what it imports from outside."""
    return await run.zap.items("context", "includeRegexs", contextName=run.own_name)


def _count(run: Execution, messages: int, before: int) -> None:
    found = run.summary.api_import or ScanApiImport(operations=None, left_out=None, requests=0)
    run.counted(
        messages=messages, api_import=found.model_copy(update={"requests": messages - before})
    )


async def _to_its_end(
    run: Execution, work: Coroutine[Any, Any, None], progress: int | None
) -> bool:
    """Whether ZAP accepted it. ZAP cannot stop an import, and goes on when nobody waits any
    more: a scan that has to end still waits.
    """
    task, stop = asyncio.ensure_future(work), None
    run.importing = True
    try:
        while not task.done():
            if stop is None:
                try:
                    await run.go_on(progress)
                except StopScanError as asked:
                    stop = asked
            else:
                await run.show(progress)
            await asyncio.wait({task}, timeout=_POLL_SECONDS)
    finally:
        task.cancel()
    error = task.exception()
    # Any answer means that it is over.
    run.importing = error is not None and not isinstance(error, ZapCallError)
    if stop is not None:
        raise stop
    if run.importing and error is not None:
        raise error
    if error is not None:
        logger.warning("ZAP refused an import", event_type="scan.import_refused", why=str(error))
    return error is None
