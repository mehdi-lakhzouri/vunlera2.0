"""Every tool that exists. The list is code: nothing is discovered, loaded or added later."""

from collections.abc import Iterable
from types import MappingProxyType
from typing import Any

from app.modules.tools.contracts import Tool
from app.modules.tools.errors import ToolError, ToolErrorCode

type AnyTool = Tool[Any, Any]


class ToolsRegistry:
    """Checked when it is built. It never changes afterwards."""

    def __init__(self, tools: Iterable[AnyTool]) -> None:
        found: dict[str, AnyTool] = {}
        for tool in tools:
            if tool.name in found:
                raise ToolError(ToolErrorCode.TOOL_INVALID, f"Two tools are named '{tool.name}'.")
            found[tool.name] = tool
        self._tools = MappingProxyType(found)

    def list_tools(self) -> tuple[AnyTool, ...]:
        return tuple(self._tools.values())

    def get(self, name: str) -> AnyTool:
        if tool := self._tools.get(name):
            return tool
        raise ToolError(ToolErrorCode.TOOL_NOT_FOUND, "This tool does not exist.")
