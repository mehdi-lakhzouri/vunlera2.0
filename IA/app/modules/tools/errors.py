"""Failures of the tools. The messages never quote an argument or a result."""

from enum import StrEnum


class ToolErrorCode(StrEnum):
    # A definition is wrong. The application does not start.
    TOOL_INVALID = "TOOL_INVALID"
    TOOL_NOT_FOUND = "TOOL_NOT_FOUND"
    # The workflow does not have this tool or its permission, or the run has no project.
    TOOL_NOT_ALLOWED = "TOOL_NOT_ALLOWED"
    TOOL_CALL_LIMIT_REACHED = "TOOL_CALL_LIMIT_REACHED"
    TOOL_INVALID_INPUT = "TOOL_INVALID_INPUT"
    # It does not exist, or belongs to another project: the same answer for both.
    TOOL_RESOURCE_NOT_FOUND = "TOOL_RESOURCE_NOT_FOUND"
    TOOL_TIMEOUT = "TOOL_TIMEOUT"
    TOOL_INVALID_OUTPUT = "TOOL_INVALID_OUTPUT"
    TOOL_OUTPUT_TOO_LARGE = "TOOL_OUTPUT_TOO_LARGE"
    TOOL_FAILED = "TOOL_FAILED"


class ToolError(Exception):
    """The message names the tool and the reason."""

    def __init__(self, code: ToolErrorCode, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
