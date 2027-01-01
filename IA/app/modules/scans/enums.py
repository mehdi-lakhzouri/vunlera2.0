from enum import StrEnum


class ScanType(StrEnum):
    # Explores the application, without analysing it.
    DISCOVERY = "DISCOVERY"
    # Explores, and analyses the traffic without attacking.
    BASELINE = "BASELINE"
    # Explores, then attacks with a policy, without analysing the traffic.
    ACTIVE = "ACTIVE"
    FULL = "FULL"


class ScanPreset(StrEnum):
    FAST = "FAST"
    BALANCED = "BALANCED"
    # BALANCED, with the changes of the user.
    CUSTOM = "CUSTOM"


class ScanBlocker(StrEnum):
    """Why a type of scan cannot run now. An administrator can fix each of them."""

    ZAP_NOT_CONFIGURED = "ZAP_NOT_CONFIGURED"
    ZAP_DISABLED = "ZAP_DISABLED"
    ZAP_NOT_CONNECTED = "ZAP_NOT_CONNECTED"
    ADD_ONS_MISSING = "ADD_ONS_MISSING"
    # For the types that attack.
    RULES_NOT_SYNCHRONIZED = "RULES_NOT_SYNCHRONIZED"
    POLICIES_NOT_SYNCHRONIZED = "POLICIES_NOT_SYNCHRONIZED"
    # ZAP changed since they were read.
    POLICIES_STALE = "POLICIES_STALE"
    POLICIES_INCOMPATIBLE = "POLICIES_INCOMPATIBLE"
    NO_POLICY = "NO_POLICY"


class ScanStatus(StrEnum):
    """The moves between them are in lifecycle.py."""

    DRAFT = "DRAFT"
    # Validated: its configuration no longer changes.
    READY = "READY"
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    # Until ZAP confirms that it stopped.
    CANCEL_REQUESTED = "CANCEL_REQUESTED"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    # The analysis did not end in time. What it found is kept.
    TIMEOUT = "TIMEOUT"


class ScanStep(StrEnum):
    """Where a running scan is. It is not a status."""

    PREPARING = "PREPARING"
    SIGNING_IN = "SIGNING_IN"
    TRADITIONAL_SPIDER = "TRADITIONAL_SPIDER"
    CLIENT_SPIDER = "CLIENT_SPIDER"
    AJAX_SPIDER = "AJAX_SPIDER"
    API_IMPORT = "API_IMPORT"
    PASSIVE_SCAN = "PASSIVE_SCAN"
    ACTIVE_SCAN = "ACTIVE_SCAN"
    COLLECTING = "COLLECTING"
    CLEANING = "CLEANING"


class ScanRuleState(StrEnum):
    """Of a rule of the attack, once the scan is over."""

    COMPLETED = "COMPLETED"
    # ZAP gave it up, and says why.
    SKIPPED = "SKIPPED"
    # It was running when the attack stopped.
    INTERRUPTED = "INTERRUPTED"
    NOT_STARTED = "NOT_STARTED"


class ScanError(StrEnum):
    """Why a scan did not complete."""

    # Refused before the first request to the application.
    CONFIGURATION_ALTERED = "CONFIGURATION_ALTERED"
    NOT_ALLOWED = "NOT_ALLOWED"
    ZAP_BUSY = "ZAP_BUSY"
    # Somebody else's work is in this ZAP: a scan would erase it.
    ZAP_IN_USE = "ZAP_IN_USE"
    ZAP_NOT_CLEAN = "ZAP_NOT_CLEAN"
    TARGET_UNREACHABLE = "TARGET_UNREACHABLE"
    # The policy of ZAP is no longer the one that was validated.
    POLICY_CHANGED = "POLICY_CHANGED"
    # ZAP did not take the rules of the scan as they were asked.
    POLICY_NOT_WRITTEN = "POLICY_NOT_WRITTEN"
    # The summary tells why.
    SIGN_IN_FAILED = "SIGN_IN_FAILED"

    SESSION_LOST = "SESSION_LOST"
    AUTHORIZATION_EXPIRED = "AUTHORIZATION_EXPIRED"
    BROWSER_UNAVAILABLE = "BROWSER_UNAVAILABLE"
    # The summary tells why.
    API_IMPORT_FAILED = "API_IMPORT_FAILED"
    OUT_OF_SCOPE = "OUT_OF_SCOPE"
    ANALYSIS_UNFINISHED = "ANALYSIS_UNFINISHED"
    STOP_NOT_CONFIRMED = "STOP_NOT_CONFIRMED"
    ZAP_ERROR = "ZAP_ERROR"
    WORKER_LOST = "WORKER_LOST"
    INTERNAL_ERROR = "INTERNAL_ERROR"


class ScanWarning(StrEnum):
    """What to know about the results of a scan, even a completed one."""

    TRADITIONAL_SPIDER_TIME_LIMIT = "TRADITIONAL_SPIDER_TIME_LIMIT"
    CLIENT_SPIDER_TIME_LIMIT = "CLIENT_SPIDER_TIME_LIMIT"
    AJAX_SPIDER_TIME_LIMIT = "AJAX_SPIDER_TIME_LIMIT"
    # ZAP refused a part of the description.
    API_PARTLY_IMPORTED = "API_PARTLY_IMPORTED"
    ACTIVE_SCAN_TIME_LIMIT = "ACTIVE_SCAN_TIME_LIMIT"
    # They took too long, or do not apply to the application.
    ACTIVE_RULES_SKIPPED = "ACTIVE_RULES_SKIPPED"
    NOTHING_ATTACKED = "NOTHING_ATTACKED"
    # The session ended during the scan. Some requests may have been anonymous.
    SIGNED_IN_AGAIN = "SIGNED_IN_AGAIN"
    # Of an imported report.
    OUT_OF_SCOPE_IGNORED = "OUT_OF_SCOPE_IGNORED"
    # Requested in spite of the exclusion. These resources are not kept.
    EXCLUDED_PATH_REACHED = "EXCLUDED_PATH_REACHED"
    RESULTS_TRUNCATED = "RESULTS_TRUNCATED"
    RESULTS_NOT_COLLECTED = "RESULTS_NOT_COLLECTED"
    # ZAP stays unavailable until it is put back in order.
    ZAP_NOT_CLEANED = "ZAP_NOT_CLEANED"


class ScanResourceSource(StrEnum):
    """What found it first."""

    TRADITIONAL_SPIDER = "TRADITIONAL_SPIDER"
    CLIENT_SPIDER = "CLIENT_SPIDER"
    AJAX_SPIDER = "AJAX_SPIDER"
    API_IMPORT = "API_IMPORT"


class ApiFormat(StrEnum):
    """Of the description of an API."""

    OPENAPI = "OPENAPI"
    GRAPHQL = "GRAPHQL"
    SOAP = "SOAP"


class ApiOperationLeftOut(StrEnum):
    """Why a scan does not call an operation of a description."""

    OUT_OF_SCOPE = "OUT_OF_SCOPE"
    # It may change data, and nobody allowed that.
    WRITES = "WRITES"
    SIGNS_OUT = "SIGNS_OUT"
    # Its address, or a definition that it refers to.
    UNREADABLE = "UNREADABLE"
    TOO_MANY = "TOO_MANY"


class ScanAlertConfidence(StrEnum):
    """As ZAP says it. FALSE_POSITIVE is its own mark, not a verdict of ours."""

    FALSE_POSITIVE = "FALSE_POSITIVE"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CONFIRMED = "CONFIRMED"


class ScanBrowser(StrEnum):
    """The ones the image of ZAP ships."""

    FIREFOX_HEADLESS = "firefox-headless"
