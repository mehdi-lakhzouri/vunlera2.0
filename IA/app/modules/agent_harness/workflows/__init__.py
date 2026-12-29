from app.core.config import Settings
from app.modules.agent_harness.workflow import Workflow
from app.modules.agent_harness.workflows.document_review import DOCUMENT_REVIEW

_WORKFLOWS = {workflow.name.value: workflow for workflow in (DOCUMENT_REVIEW,)}


def find_workflow(name: str, settings: Settings) -> Workflow | None:
    workflow = _WORKFLOWS.get(name)
    if workflow is not None and settings.is_production and (workflow.demo or workflow.tools):
        # Tools may return the findings of a deleted target: see "Tools" in the README.
        return None
    return workflow
