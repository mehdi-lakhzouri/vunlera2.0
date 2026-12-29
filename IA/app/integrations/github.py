"""Public folders of GitHub, read at one commit: the version of everything in them."""

import asyncio
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Annotated, Self

import httpx
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

_CONNECTIONS = 16
_ATTEMPTS = 2
_TIMEOUT = httpx.Timeout(10, pool=None)
_MAX_LISTING_BYTES = 2 * 1_048_576


class DownloadError(Exception):
    """The message is ours, and shown to administrators."""


@dataclass(frozen=True, slots=True)
class Folder:
    api: str
    raw: str
    branch: str
    path: str

    @classmethod
    def of(cls, repository: str, branch: str, path: str) -> Self:
        return cls(
            f"https://api.github.com/repos/{repository}",
            f"https://raw.githubusercontent.com/{repository}",
            branch,
            path,
        )


@dataclass(frozen=True, slots=True)
class Snapshot:
    version: str
    # By name.
    files: dict[str, bytes]


class _Commit(BaseModel):
    sha: str = Field(pattern=r"^[0-9a-f]{40}$")


class _File(BaseModel):
    path: str


class _Tree(BaseModel):
    tree: list[_File] = Field(min_length=1)
    truncated: bool


# Nothing that would change the address.
_NAME = re.compile(r"[\w.-]+", re.ASCII)
_COMMITS = TypeAdapter(Annotated[list[_Commit], Field(min_length=1)])


def web_client(name: str) -> httpx.AsyncClient:
    """`name` says what the documents are for, and never who asks."""
    return httpx.AsyncClient(
        timeout=_TIMEOUT,
        limits=httpx.Limits(max_connections=_CONNECTIONS),
        headers={"User-Agent": name},
    )


async def get(http: httpx.AsyncClient, url: str, max_bytes: int) -> bytes:
    """No redirect is followed: only the hosts that the code names are read."""
    for attempt in range(1, _ATTEMPTS + 1):
        try:
            async with http.stream("GET", url) as response:
                if response.status_code in {403, 429}:
                    raise DownloadError(
                        f"{response.url.host} refuses more downloads for now. Try again in an hour."
                    )
                if response.status_code == 200:
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body += chunk
                        if len(body) > max_bytes:
                            raise DownloadError("A documentation file is too large.")
                    return bytes(body)
                if response.status_code < 500:
                    break
        except httpx.HTTPError:
            pass  # One lost connection among hundreds must not stop everything.
        if attempt < _ATTEMPTS:
            await asyncio.sleep(0.5)
    raise DownloadError(f"The documentation of {httpx.URL(url).host} cannot be downloaded.")


async def read_folder(
    http: httpx.AsyncClient,
    folder: Folder,
    choose: Callable[[list[str]], Iterable[str]],
    max_file_bytes: int,
) -> Snapshot:
    """The files that `choose` takes among those of the folder: all of them, or an error."""
    try:
        query = f"path={folder.path}&sha={folder.branch}&per_page=1"
        commits = await get(http, f"{folder.api}/commits?{query}", _MAX_LISTING_BYTES)
        version = _COMMITS.validate_json(commits)[0].sha
        url = f"{folder.api}/git/trees/{version}:{folder.path}"
        listing = await get(http, url, _MAX_LISTING_BYTES)
        tree = _Tree.model_validate_json(listing)
    except ValidationError:
        raise DownloadError("GitHub does not answer as expected.") from None
    names = list(choose([file.path for file in tree.tree]))
    if tree.truncated or not names or not all(map(_NAME.fullmatch, names)):
        raise DownloadError(f"The list of the files of {folder.path} is incomplete.")

    async def read(name: str) -> bytes:
        return await get(http, f"{folder.raw}/{version}/{folder.path}/{name}", max_file_bytes)

    try:
        async with asyncio.TaskGroup() as group:
            tasks = {name: group.create_task(read(name)) for name in names}
    except ExceptionGroup as failures:
        raise failures.exceptions[0] from None
    return Snapshot(version, {name: task.result() for name, task in tasks.items()})
