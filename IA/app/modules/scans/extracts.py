"""Which parts of a long text are kept: its beginning, and what is around the points that matter.

The same for what a scan stores and for what an agent reads, so that both look at the same place.
"""

from bisect import bisect_right
from collections.abc import Callable, Collection, Iterable

# Two parts this close are one: to say that something is missing would take as much room.
_NEAR = 50

type Part = tuple[int, int]


def positions(text: str, shown: Iterable[str | None]) -> list[int]:
    """Where each of them is first."""
    return [text.index(one) for one in shown if one and one in text]


def differences(text: str, other: str | None) -> list[int]:
    """Where `text` starts to differ from `other`, and where it stops."""
    if not other or text == other:
        return []
    start = _same(text, other)
    return [start, len(text) - _same(text[start:][::-1], other[start:][::-1])]


def _same(text: str, other: str) -> int:
    """How many characters are the same from the beginning. By halves: a page may be long."""
    low, high = 0, min(len(text), len(other))
    while low < high:
        middle = (low + high + 1) // 2
        if text[low:middle] == other[low:middle]:
            low = middle
        else:
            high = middle - 1
    return low


def extract(
    text: str, points: Collection[int], room: int, read: Callable[[int, int], str] | None = None
) -> str:
    """All of it when there is room, and a line for each part that is left out.

    `read`: how a part is written, when it is not as it is.
    """
    if len(text) <= room:
        return read(0, len(text)) if read else text
    told, last = "", 0
    for start, end in _parts(len(text), points, room):
        told += _left_out(start - last) + (read(start, end) if read else text[start:end])
        last = end
    return told + _left_out(len(text) - last)


def _parts(length: int, points: Collection[int], room: int) -> list[Part]:
    """As large as the room allows, and all of the same size."""
    size = bisect_right(
        range(room + 1),
        room,
        key=lambda size: sum(end - start for start, end in _around(length, points, size)),
    )
    return _around(length, points, size - 1)


def _around(length: int, points: Collection[int], size: int) -> list[Part]:
    parts: list[Part] = []
    # What follows a point says more than what is before it.
    for start in sorted({0, *(max(0, point - size // 4) for point in points)}):
        end = min(length, start + size)
        if parts and start - parts[-1][1] <= _NEAR:
            parts[-1] = (parts[-1][0], max(end, parts[-1][1]))
        else:
            parts.append((start, end))
    return parts


def _left_out(length: int) -> str:
    return f"\n[… {length:,} characters left out …]\n" if length else ""
