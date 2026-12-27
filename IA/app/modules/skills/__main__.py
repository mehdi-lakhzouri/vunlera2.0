"""Checks and lists the skills, with no service and no settings.

uv run python -m app.modules.skills validate
uv run python -m app.modules.skills list [--json]
"""

import argparse
import asyncio
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from app.ai.providers.client import count_tokens
from app.modules.skills.errors import SkillError
from app.modules.skills.registry import DEFINITIONS, SkillsRegistry, scan


def _validate(root: Path) -> int:
    found = scan(root)
    for item in found:
        if isinstance(item, SkillError):
            print(f"INVALID  {item.message}")
        else:
            print(f"OK       {item.name} {item.version}")
    return int(any(isinstance(item, SkillError) for item in found))


async def _list(root: Path, *, as_json: bool) -> int:
    registry = SkillsRegistry(root)
    tokens = {
        info.name: await count_tokens(None, registry.load(info.name).instructions)
        for info in registry.list_skills()
    }
    if as_json:
        skills = [
            info.model_dump() | {"estimated_tokens": tokens[info.name]}
            for info in registry.list_skills()
        ]
        print(json.dumps(skills, indent=2))
        return 0
    for info in registry.list_skills():
        print(
            f"{info.name:<32} {info.version:<10} {info.category:<20}"
            f" ~{tokens[info.name]} tokens  {info.instruction_bytes} B instructions"
            f"  {info.header_bytes} B header  {info.sha256[:12]}"
        )
    return 0


def main(argv: Sequence[str] | None = None, root: Path = DEFINITIONS) -> int:
    parser = argparse.ArgumentParser(prog="app.modules.skills", description="The skills.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("validate", help="check every skill")
    listing = commands.add_parser("list", help="show every skill and its size")
    listing.add_argument("--json", action="store_true", help="with the full SHA-256")
    arguments = parser.parse_args(argv)
    try:
        if arguments.command == "validate":
            return _validate(root)
        return asyncio.run(_list(root, as_json=arguments.json))
    except SkillError as error:
        print(error.message, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
