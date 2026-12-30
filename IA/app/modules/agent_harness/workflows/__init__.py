from app.core.config import Settings
from app.modules.agent_harness.workflow import Workflow
from app.modules.agent_harness.workflows.document_review import DOCUMENT_REVIEW
from app.modules.validation.agent import FINDING_VALIDATION

_WORKFLOWS = {workflow.name.value: workflow for workflow in (DOCUMENT_REVIEW, FINDING_VALIDATION)}


def longest_run(settings: Settings) -> int:
    """In seconds. Each workflow stops by itself before."""
    return max(workflow.limits_in(settings).seconds for workflow in _WORKFLOWS.values())


def find_workflow(name: str, settings: Settings) -> Workflow | None:
    workflow = _WORKFLOWS.get(name)
    if workflow is None or not settings.is_production:
        return workflow
    # Tools may return the findings of a deleted target, and no MCP server was reviewed for
    # production: see "Tools" and "MCP documents" in the README.
    return None if workflow.demo or workflow.tools or workflow.documents else workflow
