"""Cuts a Markdown document into passages that can be read on their own.

A passage never spans two sections. Only a very long block of code is cut inside.
"""

import re
from collections.abc import Iterator
from dataclasses import dataclass

# About 500 tokens.
MAX_CHARS = 2_000
MAX_CODE_CHARS = 6_000
# Less says nothing without what surrounds it.
MIN_CHARS = 60

_FENCE = re.compile(r"\s*(```|~~~)")
_HEADING = re.compile(r"(#{1,6})\s+(.+?)\s*#*\s*")
_SENTENCE = re.compile(r"(?<=[.!?:;])\s+")
_CODE = re.compile(r"(`+[^`]*`+)")
_NOISE = (
    (re.compile(r"!\[[^\]]*\]\([^)]*\)|\{:[^}]*\}|<!--.*?-->", re.S), ""),
    (re.compile(r"\[([^\]]+)\](?:\([^)\s]*(?:\s+\"[^\"]*\")?\)|\[[^\]]*\])"), r"\1"),
    (re.compile(r"</?(?:a|b|i|em|strong|br|p|div|span|img|sup|sub|u|kbd)\b[^>]*>", re.I), ""),
    (re.compile(r"(\*\*|__)(?=\S)(.+?)(?<=\S)\1"), r"\2"),
)
_LINK_TARGET = re.compile(r"\s*\[[^\]]+\]:\s*\S+")
_TABLE_RULE = re.compile(r"\s*\|?[\s|:-]*-[\s|:-]*\|?\s*")


@dataclass(frozen=True, slots=True)
class Section:
    # From the widest heading to the closest, without the title of the document.
    headings: tuple[str, ...]
    content: str


def plain(text: str) -> str:
    """Without the marks that only a page needs. What is between backticks stays."""
    parts = _CODE.split(text)
    for number in range(0, len(parts), 2):
        for pattern, replacement in _NOISE:
            parts[number] = pattern.sub(replacement, parts[number])
    return "".join(parts)


def _sections(markdown: str) -> Iterator[tuple[tuple[str, ...], list[str]]]:
    """The blocks of each section: a block of code, or what is between two empty lines."""
    path: list[tuple[int, str]] = []
    blocks: list[str] = []
    lines: list[str] = []
    fence: str | None = None

    def close() -> None:
        if block := "\n".join(lines).strip("\n"):
            blocks.append(block if fence or _FENCE.match(block) else plain(block))
        lines.clear()

    for line in markdown.replace("\r\n", "\n").replace("\0", "").split("\n"):
        opened = _FENCE.match(line)
        if fence:
            lines.append(line)
            if opened and opened[1] == fence:
                close()
                fence = None
        elif opened:
            close()
            lines.append(line)
            fence = opened[1]
        elif heading := _HEADING.fullmatch(line):
            close()
            yield tuple(title for _, title in path), blocks
            blocks = []
            level = len(heading[1])
            path = [(depth, title) for depth, title in path if depth < level]
            path.append((level, plain(heading[2]).replace("`", "").strip(" .")))
        elif not line.strip():
            close()
        elif not _LINK_TARGET.fullmatch(line) and not _TABLE_RULE.fullmatch(line):
            lines.append(line.rstrip())
    close()
    yield tuple(title for _, title in path), blocks


def _cut(block: str, largest: int) -> Iterator[str]:
    """Between lines, then between sentences, then anywhere."""
    pieces: list[str] = []
    for line in block.split("\n"):
        if len(line) <= largest:
            pieces.append(line)
            continue
        for sentence in _SENTENCE.split(line):
            pieces.extend(sentence[i : i + largest] for i in range(0, len(sentence), largest))
    yield from _pack(pieces, "\n", largest)


def _pack(pieces: list[str], separator: str, largest: int) -> Iterator[str]:
    held = ""
    for piece in pieces:
        joined = f"{held}{separator}{piece}" if held else piece
        if held and len(joined) > largest:
            yield held
            held = piece
        else:
            held = joined
    if held:
        yield held


def _fitting(block: str) -> list[str]:
    fence = _FENCE.match(block)
    if not fence:
        return [block] if len(block) <= MAX_CHARS else list(_cut(block, MAX_CHARS))
    if len(block) <= MAX_CODE_CHARS:
        return [block]
    first, *lines = block.split("\n")
    code = "\n".join(lines).removesuffix(fence[1]).rstrip()
    return [f"{first}\n{part}\n{fence[1]}" for part in _cut(code, MAX_CHARS)]


def split(markdown: str, skipped: re.Pattern[str]) -> list[Section]:
    """`skipped`: the headings whose section says nothing by itself, such as a list of links."""
    found: list[Section] = []
    for headings, blocks in _sections(markdown):
        if any(skipped.fullmatch(heading) for heading in headings):
            continue
        fitting = [part for block in blocks for part in _fitting(block)]
        # The first heading is the title of the document.
        found.extend(
            Section(headings[1:], content)
            for content in _pack(fitting, "\n\n", MAX_CHARS)
            if len(content) >= MIN_CHARS
        )
    return found
