from enum import StrEnum


class WorkflowName(StrEnum):
    """Everything that can run. A client chooses one of them, and never describes another."""

    # On sample documents, to prove the harness. Refused in production.
    DOCUMENT_REVIEW = "DOCUMENT_REVIEW"
    # The Validation Agent: one finding, from what is already stored.
    FINDING_VALIDATION = "FINDING_VALIDATION"


class RunStatus(StrEnum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    # It asked a person something. No worker is busy with it.
    WAITING_FOR_REVIEW = "WAITING_FOR_REVIEW"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    TIMEOUT = "TIMEOUT"


class RunError(StrEnum):
    """Why a run is FAILED.

    A failure of the model is `LLM_` and its LlmErrorCode, that of a skill its SkillErrorCode,
    that of a tool its ToolErrorCode.
    """

    NOT_QUEUED = "NOT_QUEUED"
    # Its workers disappeared, each time that it started.
    WORKER_LOST = "WORKER_LOST"
    # The workflow is gone, or is not the version that the run started with.
    WORKFLOW_CHANGED = "WORKFLOW_CHANGED"
    STEP_LIMIT = "STEP_LIMIT"
    INVALID_RESULT = "INVALID_RESULT"
    INTERNAL = "INTERNAL"
