from enum import StrEnum


class KnowledgeSource(StrEnum):
    CHEAT_SHEETS = "CHEAT_SHEETS"
    CWE = "CWE"
    TOP_10 = "TOP_10"
    API_TOP_10 = "API_TOP_10"
    ZAP_ALERTS = "ZAP_ALERTS"


class PassageKind(StrEnum):
    """What a passage is for."""

    FIX = "FIX"
    WEAKNESS = "WEAKNESS"
    RISK = "RISK"
    # Of the scanner: where the search of a finding starts.
    ALERT = "ALERT"


class KnowledgeMatch(StrEnum):
    """Why a passage is given."""

    SAME_CWE = "SAME_CWE"
    # The weakness is a case of the one that the passage is about.
    BROADER_CWE = "BROADER_CWE"
    # The documentation of the scanner names the document.
    CITED = "CITED"
    # Close in meaning or in words. Nobody checked it.
    RELATED = "RELATED"


class KnowledgeSearch(StrEnum):
    """How a question was searched."""

    MEANING = "MEANING"
    # The model cannot be asked, or is not the one of the index.
    WORDS = "WORDS"
    # Without Qdrant: only what is about the weakness that the question names.
    EXACT = "EXACT"
