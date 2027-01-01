"""Keeps the files that describe an API. Nothing is called here."""

import asyncio
import hashlib
from datetime import timedelta

from sqlalchemy import delete, exists
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import save
from app.core.exceptions import invalid
from app.modules.scans import api_description
from app.modules.scans.api_description import DescriptionError
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.schemas import ApiDescriptionIn
from app.modules.scans.service import Place
from app.modules.scans.tables import ApiDescription, Scan

# Long enough to finish the form that the file was chosen in.
_KEPT_UNUSED = timedelta(days=1)


async def store_description(
    session: AsyncSession, place: Place, body: ApiDescriptionIn
) -> ApiDescription:
    try:
        # Seconds of work for a large file: the other requests go on.
        content = await asyncio.to_thread(api_description.read, body.format, body.content)
    except DescriptionError as error:
        raise invalid("content", str(error)) from None
    await session.execute(
        delete(ApiDescription).where(
            ApiDescription.target_id == place.target_id,
            ApiDescription.created_at < utc_now() - _KEPT_UNUSED,
            ~exists().where(Scan.api_description_id == ApiDescription.id),
        )
    )
    row = ApiDescription(
        id=body.id,
        project_id=place.project_id,
        target_id=place.target_id,
        format=body.format,
        file_name=body.file_name,
        content=content,
        content_hash=hashlib.sha256(content.encode()).hexdigest(),
        created_by=place.actor_id,
    )
    session.add(row)
    await save(session, "This description already exists.")
    return row
