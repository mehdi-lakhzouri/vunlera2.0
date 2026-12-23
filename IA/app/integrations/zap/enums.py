from enum import StrEnum


class ZapCheckStatus(StrEnum):
    """What the last connection check found."""

    CONNECTED = "CONNECTED"
    # ZAP answers and accepts the key, but something it needs is missing.
    DEGRADED = "DEGRADED"
    UNREACHABLE = "UNREACHABLE"
    AUTHENTICATION_FAILED = "AUTHENTICATION_FAILED"
    TIMEOUT = "TIMEOUT"
    UNKNOWN_ERROR = "UNKNOWN_ERROR"


class ZapStatus(StrEnum):
    """ZapCheckStatus, and the two states in which nothing is checked."""

    NOT_CONFIGURED = "NOT_CONFIGURED"
    DISABLED = "DISABLED"
    CONNECTED = "CONNECTED"
    DEGRADED = "DEGRADED"
    UNREACHABLE = "UNREACHABLE"
    AUTHENTICATION_FAILED = "AUTHENTICATION_FAILED"
    TIMEOUT = "TIMEOUT"
    UNKNOWN_ERROR = "UNKNOWN_ERROR"


class ZapRuleType(StrEnum):
    ACTIVE = "ACTIVE"
    PASSIVE = "PASSIVE"


class ZapRisk(StrEnum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFORMATIONAL = "INFORMATIONAL"


class ZapSyncStatus(StrEnum):
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"


class ZapCapabilityName(StrEnum):
    TRADITIONAL_SPIDER = "TRADITIONAL_SPIDER"
    AJAX_SPIDER = "AJAX_SPIDER"
    CLIENT_SPIDER = "CLIENT_SPIDER"
    PASSIVE_SCAN = "PASSIVE_SCAN"
    ACTIVE_SCAN = "ACTIVE_SCAN"
    AUTHENTICATION = "AUTHENTICATION"
    OPENAPI_IMPORT = "OPENAPI_IMPORT"
    GRAPHQL_IMPORT = "GRAPHQL_IMPORT"
    SOAP_IMPORT = "SOAP_IMPORT"
