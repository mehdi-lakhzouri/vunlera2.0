from enum import StrEnum


class FindingSource(StrEnum):
    """The scanner. A report of ZAP that was imported comes from ZAP too."""

    ZAP = "ZAP"


class FindingReviewState(StrEnum):
    """What a person decided. Nothing else changes it: not a scan, nor the lack of one."""

    UNREVIEWED = "UNREVIEWED"


class FindingTracking(StrEnum):
    """Read from the scans of a finding. That it is not seen again proves nothing."""

    NEW = "NEW"
    RECURRING = "RECURRING"
