from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.integrations.zap.enums import ZapRisk
from app.modules.findings.enums import ExchangeKind, FindingReviewState, FindingSource
from app.modules.scans.enums import ScanAlertConfidence

_TIMESTAMP = DateTime(timezone=True)


class Finding(Base):
    """One thing to look at, however many times it was observed. Nobody confirmed it.

    The documentation of the rule is in zap_rules. The counts, the scans and the addresses
    are read through the occurrences.
    """

    __tablename__ = "findings"
    __table_args__ = (
        # A finding never crosses two targets. Two workers cannot create it twice.
        UniqueConstraint("target_id", "fingerprint"),
        CheckConstraint("first_seen_at <= last_seen_at", "seen"),
    )
    # The dates of PostgreSQL are not read back, so that a flush writes in batches.
    __mapper_args__ = {"eager_defaults": False}  # noqa: RUF012

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    # Both belong to backend-next, as in `scans`.
    project_id: Mapped[UUID] = mapped_column(index=True)
    target_id: Mapped[UUID]
    source: Mapped[FindingSource] = mapped_column(Enum(FindingSource, name="finding_source"))

    # What makes it this one: see fingerprint.py. These never change.
    fingerprint: Mapped[str] = mapped_column(String(64))
    plugin_id: Mapped[int]
    alert_ref: Mapped[str] = mapped_column(String(40))
    # A page without the values of its query, or the origin for a finding of the whole site.
    url: Mapped[str] = mapped_column(String(600))
    # NULL: of the whole site, or the scanner did not tell.
    method: Mapped[str | None] = mapped_column(String(20))
    param: Mapped[str | None] = mapped_column(String(300))

    # As the scanner gave them in its most serious alert. NULL: it did not tell.
    title: Mapped[str] = mapped_column(String(300))
    severity: Mapped[ZapRisk] = mapped_column(Enum(ZapRisk, name="zap_risk"))
    confidence: Mapped[ScanAlertConfidence] = mapped_column(
        Enum(ScanAlertConfidence, name="scan_alert_confidence")
    )
    cwe_id: Mapped[int | None]
    wasc_id: Mapped[int | None]

    # The ends of the first and of the last scan that saw it.
    first_seen_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    last_seen_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    review_state: Mapped[FindingReviewState] = mapped_column(
        Enum(FindingReviewState, name="finding_review_state"),
        server_default=FindingReviewState.UNREVIEWED,
    )
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())

    @property
    def site_wide(self) -> bool:
        """An origin has no path. A page has one, `/` at least."""
        return self.url.count("/") == 2


class FindingOccurrence(Base):
    """An alert belongs to one finding. Its scan, its address and its date are its own."""

    __tablename__ = "finding_occurrences"

    # No cascade: a scan cannot disappear while a finding refers to its alerts.
    scan_alert_id: Mapped[UUID] = mapped_column(ForeignKey("scan_alerts.id"), primary_key=True)
    finding_id: Mapped[UUID] = mapped_column(
        ForeignKey("findings.id", ondelete="CASCADE"), index=True
    )


class FindingEvidence(Base):
    """A request and its answer behind an alert, short and without their secrets.

    What the scanner wrote itself (evidence, attack, details) stays in the alert. Only some
    alerts of each finding have it: see evidence.py. It goes away with its alert.
    """

    __tablename__ = "finding_evidence"

    scan_alert_id: Mapped[UUID] = mapped_column(
        ForeignKey("scan_alerts.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[ExchangeKind] = mapped_column(
        Enum(ExchangeKind, name="finding_exchange_kind"), primary_key=True
    )
    request_head: Mapped[str] = mapped_column(Text)
    request_body: Mapped[str | None] = mapped_column(Text)
    # NULL: nothing answered.
    status_code: Mapped[int | None] = mapped_column(SmallInteger)
    response_head: Mapped[str | None] = mapped_column(Text)
    # Around what the alert is about. NULL: empty, or not a text.
    response_body: Mapped[str | None] = mapped_column(Text)
    response_length: Mapped[int]
    truncated: Mapped[bool]
    # NULL: a report does not tell them.
    sent_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    duration_ms: Mapped[int | None] = mapped_column(BigInteger)
    # Of all the above: see evidence.py.
    sha256: Mapped[str] = mapped_column(String(64))
