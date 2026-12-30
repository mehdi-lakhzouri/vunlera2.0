from enum import StrEnum


class SpanKind(StrEnum):
    # A node of the graph.
    STEP = "STEP"
    # Its file is read again, and its fingerprint checked.
    SKILL = "SKILL"
    # Also the memory and the knowledge base, which are tools.
    TOOL = "TOOL"
    # Of an MCP server.
    DOCUMENT = "DOCUMENT"
    # What was chosen for the model, within its room.
    CONTEXT = "CONTEXT"
    # One question to a model. Its attempts are in `ai_usage_logs`.
    MODEL = "MODEL"
    # A question to a person, or the answer that lets the run go on.
    REVIEW = "REVIEW"


class TraceStatus(StrEnum):
    """Of an execution, and of each of its spans."""

    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    # Not a failure: a person has to answer.
    INTERRUPTED = "INTERRUPTED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class ExportStatus(StrEnum):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"


class TraceError(StrEnum):
    """What ended an execution, when the run itself has no error."""

    # Its last step was not recorded: the next execution did it again.
    WORKER_LOST = "WORKER_LOST"
    DATABASE_LOST = "DATABASE_LOST"
    TIMEOUT = "TIMEOUT"


# Nothing tells what the last step did.
LOST = frozenset({TraceError.WORKER_LOST, TraceError.DATABASE_LOST})


class ExportError(StrEnum):
    UNREACHABLE = "UNREACHABLE"
    TIMEOUT = "TIMEOUT"
    RATE_LIMITED = "RATE_LIMITED"
    UNAVAILABLE = "UNAVAILABLE"
    KEY_REFUSED = "KEY_REFUSED"
    # The same trace would be refused again.
    REJECTED = "REJECTED"
    # Its worker died each time.
    ABANDONED = "ABANDONED"
