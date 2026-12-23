from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.integrations.zap.enums import ZapCheckStatus, ZapRisk, ZapRuleType

_TIMESTAMP = DateTime(timezone=True)

MAX_TIMEOUT_SECONDS = 10


class ZapSettings(Base):
    """The one ZAP instance and what the last checks learnt. No row: not configured."""

    __tablename__ = "zap_settings"
    __table_args__ = (
        CheckConstraint("id = 1", "single_row"),
        CheckConstraint(f"timeout_seconds BETWEEN 1 AND {MAX_TIMEOUT_SECONDS}", "timeout"),
        CheckConstraint("(add_ons IS NULL) = (inventory_at IS NULL)", "inventory"),
        CheckConstraint("jsonb_typeof(add_ons) = 'array'", "add_ons"),
        CheckConstraint("(last_status IS NULL) = (last_checked_at IS NULL)", "last_check"),
        CheckConstraint(
            "rules_sync_attempted_at IS NOT NULL"
            " OR (rules_synced_at IS NULL AND rules_sync_error IS NULL)",
            "rules_sync",
        ),
    )
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012

    id: Mapped[int] = mapped_column(
        SmallInteger, primary_key=True, autoincrement=False, server_default=text("1")
    )
    base_url: Mapped[str] = mapped_column(String(300))
    # Encrypted API key: see app/core/credentials.py.
    credential_ciphertext: Mapped[str] = mapped_column(Text)
    timeout_seconds: Mapped[int]
    enabled: Mapped[bool] = mapped_column(server_default=text("true"))

    # NULL until the first check of the current address and key.
    last_status: Mapped[ZapCheckStatus | None] = mapped_column(
        Enum(ZapCheckStatus, name="zap_check_status")
    )
    # Our own explanation, never what ZAP answered.
    last_message: Mapped[str | None] = mapped_column(String(300))
    latency_ms: Mapped[int | None]
    # False: ZAP also obeys callers that have no key.
    api_key_required: Mapped[bool | None]
    last_checked_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    last_success_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    last_failure_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)

    # Kept when a later check fails.
    version: Mapped[str | None] = mapped_column(String(40))
    # [{id, name, version, status}], read at inventory_at.
    add_ons: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB(none_as_null=True))
    inventory_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)

    # The last synchronization of zap_rules with this instance.
    rules_sync_attempted_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # Our own explanation. NULL: the last attempt succeeded.
    rules_sync_error: Mapped[str | None] = mapped_column(String(300))
    # The rest describes the last success, and is kept when a later attempt fails.
    rules_synced_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    rules_added: Mapped[int | None]
    rules_modified: Mapped[int | None]
    rules_unavailable: Mapped[int | None]
    rules_zap_version: Mapped[str | None] = mapped_column(String(40))
    rules_documentation_version: Mapped[str | None] = mapped_column(String(40))

    # Users of backend-next. Its tables are out of reach, so there is no foreign key.
    created_by: Mapped[UUID | None]
    updated_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())
    # Of the settings: a check does not touch it.
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP, server_default=func.now())

    def forget_check(self) -> None:
        """The last check was made with another key, or too long ago to be shown."""
        self.last_status = self.last_message = self.last_checked_at = None
        self.latency_ms = self.api_key_required = None

    def forget_instance(self) -> None:
        """Another address is another ZAP."""
        self.forget_check()
        self.version = self.add_ons = self.inventory_at = None
        self.last_success_at = self.last_failure_at = None
        # The rules stay until the next synchronization replaces them.
        self.rules_sync_attempted_at = self.rules_synced_at = self.rules_sync_error = None
        self.rules_added = self.rules_modified = self.rules_unavailable = None
        self.rules_zap_version = self.rules_documentation_version = None

    def switch(self, *, enabled: bool) -> None:
        if enabled and not self.enabled:
            self.forget_check()
        self.enabled = enabled


class ZapRule(Base):
    """One alert of one scan rule, so a rule with several alerts has several rows.

    A rule that disappears from ZAP stays, with `unavailable_at`: past findings may
    still name it.
    """

    __tablename__ = "zap_rules"
    __table_args__ = (
        CheckConstraint("plugin_id >= 0", "plugin_id"),
        CheckConstraint(
            "alert_ref = plugin_id::text OR alert_ref LIKE plugin_id::text || '-%'", "alert_ref"
        ),
        CheckConstraint("cwe_id > 0", "cwe_id"),
        CheckConstraint("wasc_id > 0", "wasc_id"),
        CheckConstraint("jsonb_typeof(reference_urls) = 'array'", "reference_urls"),
        CheckConstraint("jsonb_typeof(tags) = 'array'", "tags"),
        CheckConstraint(
            "(documentation_url IS NULL) = (documentation_version IS NULL)", "documentation"
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    # The rule in ZAP, for example 10038, and one of its alerts: 10038-1. A rule with a
    # single alert has the same value in both.
    plugin_id: Mapped[int] = mapped_column(index=True)
    alert_ref: Mapped[str] = mapped_column(String(40), unique=True)
    rule_type: Mapped[ZapRuleType] = mapped_column(
        Enum(ZapRuleType, name="zap_rule_type"), index=True
    )
    # Names of the rule and of the alert.
    plugin_name: Mapped[str] = mapped_column(String(300))
    name: Mapped[str] = mapped_column(String(300))
    # release, beta or alpha.
    maturity: Mapped[str | None] = mapped_column(String(20))

    # From the documentation: NULL or empty for a rule that has none. The CWE and the
    # WASC of an active rule can come from ZAP.
    description: Mapped[str | None] = mapped_column(Text)
    solution: Mapped[str | None] = mapped_column(Text)
    risk: Mapped[ZapRisk | None] = mapped_column(Enum(ZapRisk, name="zap_risk"), index=True)
    cwe_id: Mapped[int | None] = mapped_column(index=True)
    wasc_id: Mapped[int | None]
    reference_urls: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'"))
    tags: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'"))
    add_on_id: Mapped[str | None] = mapped_column(String(100), index=True)
    documentation_url: Mapped[str | None] = mapped_column(String(300))
    help_url: Mapped[str | None] = mapped_column(String(300))

    # Where and when the last synchronization found all this.
    documentation_version: Mapped[str | None] = mapped_column(String(40))
    zap_version: Mapped[str] = mapped_column(String(40))
    add_on_version: Mapped[str | None] = mapped_column(String(40))
    last_synced_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    # NULL: installed.
    unavailable_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    # Of the rule itself: finding it unchanged does not touch it.
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP)

    @property
    def available(self) -> bool:
        return self.unavailable_at is None
