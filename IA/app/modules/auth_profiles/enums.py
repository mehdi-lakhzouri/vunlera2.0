from enum import StrEnum


class AuthMethod(StrEnum):
    BROWSER = "BROWSER"
    # Basic, Digest or NTLM: the server says which.
    HTTP = "HTTP"
    FORM = "FORM"
    JSON = "JSON"
    # A session that a person opened elsewhere, pasted as cookies.
    MANUAL = "MANUAL"
    # The AI of ZAP finds how to sign in once, then its approved script is replayed.
    AI_ASSISTED = "AI_ASSISTED"


class AuthProfileStatus(StrEnum):
    """Deduced from the tests, never stored. About the configuration, not about a session."""

    NOT_TESTED = "NOT_TESTED"
    TESTING = "TESTING"
    VERIFIED = "VERIFIED"
    FAILED = "FAILED"
    INCONCLUSIVE = "INCONCLUSIVE"
    # It was tested, but the profile, the scope or ZAP changed since, or too long ago.
    STALE = "STALE"
    DISABLED = "DISABLED"


class AuthProfileState(StrEnum):
    ACTIVE = "ACTIVE"
    ARCHIVED = "ARCHIVED"
    DELETED = "DELETED"


class AuthTestStatus(StrEnum):
    """How the execution went. What it found is the verdict."""

    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    TIMED_OUT = "TIMED_OUT"


class AuthTestVerdict(StrEnum):
    VERIFIED = "VERIFIED"
    FAILED = "FAILED"
    INCONCLUSIVE = "INCONCLUSIVE"


class AuthTestStep(StrEnum):
    PREPARING = "PREPARING"
    CHECKING_ANONYMOUS = "CHECKING_ANONYMOUS"
    SIGNING_IN = "SIGNING_IN"
    VERIFYING = "VERIFYING"


class AuthTestReason(StrEnum):
    """Why there is no verdict, or why it is not VERIFIED."""

    # Verdict FAILED.
    LOGIN_FAILED = "LOGIN_FAILED"
    IDENTITY_MISMATCH = "IDENTITY_MISMATCH"
    # A CAPTCHA or a second factor. It is never bypassed.
    CHALLENGE = "CHALLENGE"
    # ZAP reached an address outside the scope: its firewall does not limit it.
    OUT_OF_SCOPE = "OUT_OF_SCOPE"
    # Verdict INCONCLUSIVE.
    PROOF_IS_PUBLIC = "PROOF_IS_PUBLIC"
    PREVIOUS_SESSION_ACTIVE = "PREVIOUS_SESSION_ACTIVE"
    # The test could not run.
    NOT_ALLOWED = "NOT_ALLOWED"
    AUTHORIZATION_EXPIRED = "AUTHORIZATION_EXPIRED"
    CREDENTIALS_UNREADABLE = "CREDENTIALS_UNREADABLE"
    ZAP_BUSY = "ZAP_BUSY"
    # It holds the work of somebody else, which a test would erase.
    ZAP_IN_USE = "ZAP_IN_USE"
    ZAP_ERROR = "ZAP_ERROR"
    TARGET_UNREACHABLE = "TARGET_UNREACHABLE"
    AI_UNAVAILABLE = "AI_UNAVAILABLE"
    SCRIPT_REFUSED = "SCRIPT_REFUSED"
    WORKER_LOST = "WORKER_LOST"
    TIMED_OUT = "TIMED_OUT"
    INTERNAL_ERROR = "INTERNAL_ERROR"


class AuthBlocker(StrEnum):
    """What prevents any test, or those of one method."""

    ZAP_NOT_READY = "ZAP_NOT_READY"
    # ZAP must be configured in https, with its certificate.
    ZAP_NOT_SECURE = "ZAP_NOT_SECURE"
    NETWORK_NOT_RESTRICTED = "NETWORK_NOT_RESTRICTED"
    NO_LABORATORY = "NO_LABORATORY"
    MISSING_ADD_ONS = "MISSING_ADD_ONS"
    SCRIPT_TRANSFER_DISABLED = "SCRIPT_TRANSFER_DISABLED"


class AuthScriptStatus(StrEnum):
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
