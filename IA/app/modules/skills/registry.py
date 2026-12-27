"""The skills of the repository. Instructions are read only when a workflow activates them."""

from functools import lru_cache
from pathlib import Path
from types import MappingProxyType

from app.modules.skills.errors import SkillError, SkillErrorCode
from app.modules.skills.loader import read_skill
from app.modules.skills.schemas import Skill, SkillInfo, SkillRef

DEFINITIONS = Path(__file__).parent / "definitions"


def _inspect(directory: Path) -> SkillInfo | SkillError:
    try:
        return read_skill(directory).info
    except SkillError as error:
        return error


def scan(root: Path) -> list[SkillInfo | SkillError]:
    """Every entry of the root, by name: the skill without its instructions, or its problem."""
    try:
        directories = sorted(root.iterdir(), key=lambda entry: entry.name)
    except OSError:
        directories = []
    if not directories:
        message = f"The skills directory '{root.name}' is missing, empty or unreadable."
        raise SkillError(SkillErrorCode.SKILL_INVALID, message)
    return [_inspect(directory) for directory in directories]


def _changed(name: str, reason: str = "") -> SkillError:
    message = f"Skill '{name}' is no longer the one that was selected. {reason}"
    return SkillError(SkillErrorCode.SKILL_CHANGED, message.rstrip())


class SkillsRegistry:
    """Everything is validated once, when it is built. It never changes afterwards."""

    def __init__(self, root: Path) -> None:
        found = scan(root)
        problems = [item.message for item in found if isinstance(item, SkillError)]
        if problems:
            raise SkillError(SkillErrorCode.SKILL_INVALID, "\n".join(problems))
        self._root = root.absolute()
        self._skills = MappingProxyType(
            {item.name: item for item in found if isinstance(item, SkillInfo)}
        )

    def list_skills(self) -> tuple[SkillInfo, ...]:
        return tuple(self._skills.values())

    def get(self, name: str) -> SkillInfo:
        """Only names found at discovery: a path is never one of them."""
        if info := self._skills.get(name):
            return info
        raise SkillError(SkillErrorCode.SKILL_NOT_FOUND, "This skill does not exist.")

    def load(self, name: str) -> Skill:
        return self.activate(self.get(name).ref)

    def activate(self, ref: SkillRef) -> Skill:
        """The skill that a run recorded, or SKILL_CHANGED: never other instructions."""
        info = self._skills.get(ref.name)
        if info is None or info.ref != ref:
            raise _changed(ref.name)
        try:
            skill = read_skill(self._root / ref.name)
        except SkillError as error:
            raise _changed(ref.name, error.message) from error
        if skill.info != info:
            raise _changed(ref.name)
        return skill


@lru_cache
def get_registry() -> SkillsRegistry:
    return SkillsRegistry(DEFINITIONS)
