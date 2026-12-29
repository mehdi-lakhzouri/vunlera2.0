"""Failures of the skills. The messages never quote a value or an instruction of a file."""

from enum import StrEnum


class SkillErrorCode(StrEnum):
    SKILL_NOT_FOUND = "SKILL_NOT_FOUND"
    SKILL_INVALID = "SKILL_INVALID"
    # Not the skill that was discovered, or that a run started with.
    SKILL_CHANGED = "SKILL_CHANGED"


class SkillError(Exception):
    """The message names the skill and what to fix."""

    def __init__(self, code: SkillErrorCode, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
