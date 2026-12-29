from enum import StrEnum


class MemoryStatus(StrEnum):
    """Who stands behind a memory. Only an answer of a person makes the last two."""

    # The code of a workflow read it in the records. Nobody verified it.
    OBSERVATION = "OBSERVATION"
    # A model wrote it.
    PROPOSAL = "PROPOSAL"
    # A person accepted it as it is.
    VALIDATED = "VALIDATED"
    # A person wrote it, instead of what was proposed.
    CORRECTED = "CORRECTED"

    @property
    def is_human(self) -> bool:
        return self in {MemoryStatus.VALIDATED, MemoryStatus.CORRECTED}
