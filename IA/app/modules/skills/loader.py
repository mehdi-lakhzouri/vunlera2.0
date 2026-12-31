"""Reads one skill from the disk, and refuses what Vunlera does not support."""

import hashlib
from pathlib import Path
from typing import Any, cast

import yaml
from pydantic import ValidationError

from app.modules.skills.errors import SkillError, SkillErrorCode
from app.modules.skills.schemas import Skill, SkillHeader, SkillInfo

SKILL_FILE = "SKILL.md"
MAX_HEADER_BYTES = 2_048
MAX_INSTRUCTION_BYTES = 8_192
# Checked before reading. Twice, since CRLF may double a file: the exact limits come after.
_MAX_FILE_BYTES = 2 * (MAX_HEADER_BYTES + MAX_INSTRUCTION_BYTES)

# The instructions are prose: nothing to run, nothing to fetch.
_REFUSED = {"```": "a code fence", "~~~": "a code fence", "://": "a URL"}


class _HeaderError(yaml.MarkedYAMLError):
    """`problem` is ours: that of PyYAML may quote the file."""


class _HeaderLoader(yaml.SafeLoader):
    """Safe YAML without what hides a value: duplicate keys, anchors, aliases and tags."""

    def compose_node(self, parent: Any, index: Any) -> Any:
        event = cast("Any", self.peek_event())
        if getattr(event, "anchor", None) or getattr(event, "tag", None):
            problem = "anchors, aliases and tags are not supported"
            raise _HeaderError(problem=problem, problem_mark=event.start_mark)
        return super().compose_node(parent, index)

    def construct_mapping(self, node: Any, deep: bool = False) -> dict[Any, Any]:
        mapping = super().construct_mapping(node, deep)
        if len(mapping) != len(node.value):
            raise _HeaderError(
                problem="a key of this mapping appears twice", problem_mark=node.start_mark
            )
        return mapping


def _invalid(name: str, problem: str) -> SkillError:
    return SkillError(SkillErrorCode.SKILL_INVALID, f"Skill '{name}': {problem}.")


def _read_file(directory: Path) -> str:
    """The text of the only file of the directory, with LF newlines on every system."""
    name = directory.name
    if directory.is_symlink() or directory.is_junction():
        raise _invalid(name, "the directory is a link")
    if not directory.is_dir():
        raise _invalid(name, "it is not a directory")
    entries = sorted(entry.name for entry in directory.iterdir())
    if SKILL_FILE not in entries:
        raise _invalid(name, f"{SKILL_FILE} is missing")
    if len(entries) > 1:
        others = ", ".join(entry for entry in entries if entry != SKILL_FILE)
        raise _invalid(name, f"only {SKILL_FILE} is supported yet, remove {others}")
    file = directory / SKILL_FILE
    if file.is_symlink() or not file.is_file():
        raise _invalid(name, f"{SKILL_FILE} is not a regular file")
    if file.stat().st_size > _MAX_FILE_BYTES:
        raise _invalid(name, f"{SKILL_FILE} is larger than {_MAX_FILE_BYTES} bytes")
    return file.read_bytes().decode().replace("\r\n", "\n").replace("\r", "\n")


def _parse_header(name: str, header: str) -> SkillHeader:
    try:
        # A subclass of SafeLoader.
        fields: Any = yaml.load(header, _HeaderLoader)  # noqa: S506
    except yaml.MarkedYAMLError as error:
        problem = error.problem if isinstance(error, _HeaderError) else "it is not valid YAML"
        where = f" (line {error.problem_mark.line + 1})" if error.problem_mark else ""
        raise _invalid(name, f"frontmatter{where}: {problem}") from None
    except (yaml.YAMLError, ArithmeticError, ValueError, RecursionError):
        # PyYAML converts dates and base 60 numbers, and does not check them.
        raise _invalid(name, "frontmatter: it is not valid YAML") from None
    if not isinstance(fields, dict):
        raise _invalid(name, "the frontmatter is not a mapping")
    if "allowed-tools" in fields:
        raise _invalid(name, "allowed-tools is refused: a skill never grants a permission")
    try:
        return SkillHeader.model_validate(fields)
    except ValidationError as error:
        problems = "; ".join(
            f"{'.'.join(map(str, item['loc']))}: {item['msg']}" for item in error.errors()
        )
        raise _invalid(name, problems) from None


def read_skill(directory: Path) -> Skill:
    name = directory.name
    try:
        text = _read_file(directory)
    except UnicodeDecodeError:
        raise _invalid(name, f"{SKILL_FILE} is not UTF-8") from None
    except OSError as error:
        raise _invalid(name, f"it cannot be read ({type(error).__name__})") from None

    if not text.startswith("---\n"):
        raise _invalid(name, f"{SKILL_FILE} must start with a '---' line, without a BOM")
    # The header keeps the end of the first line: YAML then counts the lines of the file.
    header, closing, body = text.removeprefix("---").partition("\n---\n")
    if not closing:
        raise _invalid(name, "the frontmatter has no closing '---' line")
    instructions = body.strip()
    if not instructions:
        raise _invalid(name, "there are no instructions after the frontmatter")
    header_bytes, instruction_bytes = len(header.encode()), len(instructions.encode())
    if header_bytes > MAX_HEADER_BYTES:
        raise _invalid(name, f"the frontmatter is larger than {MAX_HEADER_BYTES} bytes")
    if len(body.encode()) > MAX_INSTRUCTION_BYTES:
        raise _invalid(name, f"the instructions are larger than {MAX_INSTRUCTION_BYTES} bytes")
    for marker, what in _REFUSED.items():
        if marker in body:
            line = text.count("\n", 0, text.index(marker, len(text) - len(body))) + 1
            raise _invalid(name, f"the instructions hold {what} (line {line})")

    fields = _parse_header(name, header)
    if fields.name != name:
        raise _invalid(name, "the name in the frontmatter is not that of the directory")
    info = SkillInfo(
        name=name,
        description=fields.description,
        version=fields.metadata.version,
        category=fields.metadata.category,
        owner=fields.metadata.owner,
        sha256=hashlib.sha256(text.encode()).hexdigest(),
        header_bytes=header_bytes,
        instruction_bytes=instruction_bytes,
    )
    return Skill(info=info, instructions=instructions)
