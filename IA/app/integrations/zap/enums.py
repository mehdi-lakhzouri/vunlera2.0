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


class ZapAttackStrength(StrEnum):
    # That of the policy, which the API of ZAP does not tell.
    DEFAULT = "DEFAULT"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    INSANE = "INSANE"


class ZapAlertThreshold(StrEnum):
    # The rule is disabled.
    OFF = "OFF"
    # That of the policy, as above.
    DEFAULT = "DEFAULT"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class ZapPolicySource(StrEnum):
    """Deduced from the name of the policy: ZAP does not tell."""

    ADD_ON = "ADD_ON"
    # Shipped in the official container images of ZAP.
    DOCKER_IMAGE = "DOCKER_IMAGE"
    UNKNOWN = "UNKNOWN"


class ZapPolicyStatus(StrEnum):
    AVAILABLE = "AVAILABLE"
    # ZAP no longer has it.
    UNAVAILABLE = "UNAVAILABLE"
    # ZAP changed since the last synchronization.
    STALE = "STALE"
    # It enables rules that cannot run.
    INCOMPATIBLE = "INCOMPATIBLE"


class ZapStaleReason(StrEnum):
    INSTANCE_CHANGED = "INSTANCE_CHANGED"
    VERSION_CHANGED = "VERSION_CHANGED"
    ADD_ONS_CHANGED = "ADD_ONS_CHANGED"
    RULES_CHANGED = "RULES_CHANGED"


class ZapMissingReason(StrEnum):
    # The catalog of rules never had it: it may need a synchronization.
    NOT_IN_CATALOG = "NOT_IN_CATALOG"
    # ZAP had it, and lost it.
    UNAVAILABLE = "UNAVAILABLE"


class ZapAddOnsChangeStatus(StrEnum):
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"


class ZapCallbackService(StrEnum):
    """Which server the application may be asked to call during an attack."""

    OFF = "OFF"
    # That of ZAP.
    PRIVATE = "PRIVATE"
    # An Interactsh server: whoever runs it sees the calls.
    PUBLIC = "PUBLIC"


class ZapCallbackProblem(StrEnum):
    ADD_ON_MISSING = "ADD_ON_MISSING"
    ADDRESS_MISSING = "ADDRESS_MISSING"


class ZapCapabilityName(StrEnum):
    TRADITIONAL_SPIDER = "TRADITIONAL_SPIDER"
    AJAX_SPIDER = "AJAX_SPIDER"
    CLIENT_SPIDER = "CLIENT_SPIDER"
    PASSIVE_SCAN = "PASSIVE_SCAN"
    ACTIVE_SCAN = "ACTIVE_SCAN"
    AUTHENTICATION = "AUTHENTICATION"
    AI_AUTHENTICATION = "AI_AUTHENTICATION"
    OPENAPI_IMPORT = "OPENAPI_IMPORT"
    GRAPHQL_IMPORT = "GRAPHQL_IMPORT"
    SOAP_IMPORT = "SOAP_IMPORT"
    CALLBACKS = "CALLBACKS"
