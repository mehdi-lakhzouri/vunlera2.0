from enum import StrEnum


class FindingSource(StrEnum):
    """The scanner. A report of ZAP that was imported comes from ZAP too."""

    ZAP = "ZAP"


class FindingReviewState(StrEnum):
    """What a person decided. Nothing else changes it: not a scan, nor the lack of one."""

    UNREVIEWED = "UNREVIEWED"
    # As a verdict of `validation/enums.py`. The last decision holds.
    TRUE_POSITIVE = "TRUE_POSITIVE"
    FALSE_POSITIVE = "FALSE_POSITIVE"
    INCONCLUSIVE = "INCONCLUSIVE"


class FindingTracking(StrEnum):
    """Read from the scans of a finding. That it is not seen again proves nothing."""

    NEW = "NEW"
    RECURRING = "RECURRING"


class ExchangeKind(StrEnum):
    # What raised the alert. For an active rule, the attack and its answer.
    OBSERVED = "OBSERVED"
    # What the active rule started from: the same request, before the attack.
    ORIGINAL = "ORIGINAL"


class EvidenceCompleteness(StrEnum):
    """Of the evidence, not of the proof: a complete one may be a false positive."""

    # With the request and the answer, even shortened.
    COMPLETE = "COMPLETE"
    # Only what the scanner wrote in the alert.
    PARTIAL = "PARTIAL"


class EvidenceAvailability(StrEnum):
    """Of a finding: the best that one of its alerts has."""

    COMPLETE = "COMPLETE"
    PARTIAL = "PARTIAL"
    # The scanner left nothing. It does not make the finding a false positive.
    NONE = "NONE"
