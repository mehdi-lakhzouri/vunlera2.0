from app.core.config import Settings
from app.modules.agent_harness.workflow import Workflow
from app.modules.agent_harness.workflows.document_review import DOCUMENT_REVIEW

_WORKFLOWS = {workflow.name.value: workflow for workflow in (DOCUMENT_REVIEW,)}


def find_workflow(name: str, settings: Settings) -> Workflow | None:
    workflow = _WORKFLOWS.get(name)
    if workflow is None or not settings.is_production:
        return workflow
    # Tools may return the findings of a deleted target, and no MCP server was reviewed for
    # production: see "Tools" and "MCP documents" in the README.
    return None if workflow.demo or workflow.tools or workflow.documents else workflow
