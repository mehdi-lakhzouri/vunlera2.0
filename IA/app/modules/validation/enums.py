from enum import StrEnum


class Verdict(StrEnum):
    """What the agent proposes, or what a person decided. Never what the scanner said."""

    TRUE_POSITIVE = "TRUE_POSITIVE"
    # An observation shows that the weakness is not there. A missing one never does.
    FALSE_POSITIVE = "FALSE_POSITIVE"
    INCONCLUSIVE = "INCONCLUSIVE"


class NextStep(StrEnum):
    """What the model decides, each time that it is asked."""

    CONTINUE = "CONTINUE"
    COMPLETE = "COMPLETE"
    # A person has to decide.
    ESCALATE = "ESCALATE"


class Source(StrEnum):
    """All that the model may ask to read. `reading.py` maps each one to a tool."""

    EVIDENCE = "EVIDENCE"
    EXCHANGE = "EXCHANGE"
    OCCURRENCES = "OCCURRENCES"
    RULE = "RULE"
    KNOWLEDGE = "KNOWLEDGE"
    HISTORY = "HISTORY"


class Category(StrEnum):
    """The findings that the agent knows how to assess. Each one has its skill."""

    SECURITY_HEADERS = "SECURITY_HEADERS"
    COOKIES = "COOKIES"
    INFORMATION_DISCLOSURE = "INFORMATION_DISCLOSURE"
    MIXED_CONTENT = "MIXED_CONTENT"
    CORS = "CORS"
    SQL_INJECTION = "SQL_INJECTION"
    CROSS_SITE_SCRIPTING = "CROSS_SITE_SCRIPTING"
    BROKEN_ACCESS_CONTROL = "BROKEN_ACCESS_CONTROL"
    SERVER_SIDE_REQUEST_FORGERY = "SERVER_SIDE_REQUEST_FORGERY"


class ReferenceKind(StrEnum):
    # An alert of this finding. The only one that supports a verdict.
    EVIDENCE = "EVIDENCE"
    RULE = "RULE"
    PASSAGE = "PASSAGE"
    MEMORY = "MEMORY"


class Check(StrEnum):
    """What the code saw by itself in a stored answer: see `checks.py`."""

    # What the rule reports as absent: a header, or the attribute of a cookie.
    ABSENT = "ABSENT"
    PRESENT = "PRESENT"
    # The header that is the weakness.
    SENT = "SENT"
    NO_VERSION = "NO_VERSION"
    # The tags that were sent.
    MARKUP_RETURNED = "MARKUP_RETURNED"
    MARKUP_ENCODED = "MARKUP_ENCODED"
    # Where the answer sends the browser.
    LEADS_OUT = "LEADS_OUT"
    STAYS_IN = "STAYS_IN"
    # What the scanner quoted as the effect of its attack is there.
    QUOTE_RETURNED = "QUOTE_RETURNED"


class Problem(StrEnum):
    """Why the code refuses a decision. The model is told, and decides again."""

    UNREADABLE = "UNREADABLE"
    NO_SOURCE = "NO_SOURCE"
    ALREADY_READ = "ALREADY_READ"
    # The evidence that exists was not looked at.
    TOO_EARLY = "TOO_EARLY"
    NO_VERDICT = "NO_VERDICT"
    NO_ASSESSMENT = "NO_ASSESSMENT"
    NO_OPEN_QUESTION = "NO_OPEN_QUESTION"
    UNKNOWN_REFERENCE = "UNKNOWN_REFERENCE"
    NOT_EVIDENCE = "NOT_EVIDENCE"
    BOTH_WAYS = "BOTH_WAYS"
    NO_EVIDENCE = "NO_EVIDENCE"
    EXCHANGE_NOT_READ = "EXCHANGE_NOT_READ"
    # It was read, and did not fit in the request that led to the decision.
    NO_ROOM = "NO_ROOM"
    ABSENCE_UNPROVEN = "ABSENCE_UNPROVEN"
    FALSE_POSITIVE_UNPROVEN = "FALSE_POSITIVE_UNPROVEN"
    # A false positive, and something that it does not know.
    QUESTION_LEFT = "QUESTION_LEFT"
    # A false positive, before the exchange of each alert was read. The code then reads the others.
    OTHERS_UNREAD = "OTHERS_UNREAD"
    # What it writes does not come from what it read: see `grounding.py`.
    NO_EXCERPT = "NO_EXCERPT"
    EXCERPT_NOT_FOUND = "EXCERPT_NOT_FOUND"
    # The words of the application can be copied, and it copied others.
    NOT_THE_ANSWER = "NOT_THE_ANSWER"
    # They are of the application, and far from what the finding is about.
    BESIDE_THE_POINT = "BESIDE_THE_POINT"
    # They only repeat what the scanner reports, and the verdict denies it.
    ONLY_REPORTED = "ONLY_REPORTED"
    # There are none, or no answer is stored.
    ATTACK_UNPROVEN = "ATTACK_UNPROVEN"
    # The code saw the opposite of the verdict.
    CONTRADICTED = "CONTRADICTED"
    OTHER_VERDICT = "OTHER_VERDICT"
    UNSEEN_DETAIL = "UNSEEN_DETAIL"


class Termination(StrEnum):
    """Why the loop ended. Only the first two were decided by the model."""

    CONCLUDED = "CONCLUDED"
    ESCALATED = "ESCALATED"
    # No model was asked.
    UNSUPPORTED_CATEGORY = "UNSUPPORTED_CATEGORY"
    INVALID_DECISIONS = "INVALID_DECISIONS"
    ITERATION_LIMIT = "ITERATION_LIMIT"
    MODEL_CALL_LIMIT = "MODEL_CALL_LIMIT"
    TOOL_CALL_LIMIT = "TOOL_CALL_LIMIT"
    TOKEN_LIMIT = "TOKEN_LIMIT"  # noqa: S105
    TIME_LIMIT = "TIME_LIMIT"


class Limitation(StrEnum):
    """What the reader of a verdict has to know, found by the code."""

    # No request and no answer are kept for this finding.
    NO_STORED_EXCHANGE = "NO_STORED_EXCHANGE"
    # The finding has more alerts than the agent reads.
    MORE_ALERTS = "MORE_ALERTS"
    SOURCE_UNAVAILABLE = "SOURCE_UNAVAILABLE"
    # A stored answer was changed since it was collected. It supports nothing.
    ALTERED_EVIDENCE = "ALTERED_EVIDENCE"
    # The model decided without a part of what was read: its context is too small.
    CONTEXT_TOO_SMALL = "CONTEXT_TOO_SMALL"
    # A FALSE_POSITIVE is proposed, and the stored answer holds what the scanner quoted.
    QUOTE_IN_ANSWER = "QUOTE_IN_ANSWER"
    # The scanner compared pages, or measured a time: nothing that is stored shows it again.
    NOTHING_QUOTED = "NOTHING_QUOTED"
    # The text names something that nothing that was read holds.
    UNSEEN_DETAIL = "UNSEEN_DETAIL"


class Blocker(StrEnum):
    """Why an analysis cannot start now. Nothing is sent to find it out."""

    NOT_SUPPORTED = "NOT_SUPPORTED"
    # The profile of the agent has no model that can answer.
    NO_MODEL = "NO_MODEL"
    AI_DISABLED = "AI_DISABLED"
    BUDGET_EXCEEDED = "BUDGET_EXCEEDED"
    # The agent is not open in this environment.
    UNAVAILABLE = "UNAVAILABLE"


class AnalysisState(StrEnum):
    """Where a finding is with the agent: its latest run that nobody stopped. Stored nowhere."""

    # The agent does not know this kind of finding. A person still decides.
    NOT_SUPPORTED = "NOT_SUPPORTED"
    NOT_ANALYSED = "NOT_ANALYSED"
    # It waits for a worker, or a worker is busy with it.
    IN_PROGRESS = "IN_PROGRESS"
    # The agent asks a person before it ends.
    WAITING_FOR_REVIEW = "WAITING_FOR_REVIEW"
    ANALYSED = "ANALYSED"
    # The latest run proposed nothing. An earlier verdict may be there.
    FAILED = "FAILED"


class ReviewStatus(StrEnum):
    """Read from the other columns, and stored nowhere."""

    NOT_REQUIRED = "NOT_REQUIRED"
    PENDING = "PENDING"
    REVIEWED = "REVIEWED"
