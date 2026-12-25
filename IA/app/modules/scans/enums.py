from enum import StrEnum


class ScanType(StrEnum):
    # Explores the application, without analysing it.
    DISCOVERY = "DISCOVERY"
    # Explores, and analyses the traffic without attacking.
    BASELINE = "BASELINE"
    # Explores briefly, then attacks with a policy.
    ACTIVE = "ACTIVE"
    FULL = "FULL"


class ScanPreset(StrEnum):
    FAST = "FAST"
    BALANCED = "BALANCED"
    # BALANCED, with the changes of the user.
    CUSTOM = "CUSTOM"


class ScanStatus(StrEnum):
    DRAFT = "DRAFT"
    # Validated: its configuration no longer changes.
    READY = "READY"


class ScanBrowser(StrEnum):
    """The ones the image of ZAP ships."""

    FIREFOX_HEADLESS = "firefox-headless"
