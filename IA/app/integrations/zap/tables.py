from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Computed,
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
from app.integrations.zap.enums import (
    ZapCallbackService,
    ZapCheckStatus,
    ZapPolicySource,
    ZapRisk,
    ZapRuleType,
)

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
        CheckConstraint(
            "policies_sync_attempted_at IS NOT NULL"
            " OR (policies_synced_at IS NULL AND policies_sync_error IS NULL)",
            "policies_sync",
        ),
        CheckConstraint("(callback_address IS NULL) = (callback_port IS NULL)", "callback_address"),
        CheckConstraint("callback_port BETWEEN 1 AND 65535", "callback_port"),
        CheckConstraint(
            "callback_service <> 'PUBLIC' OR callback_server IS NOT NULL", "callback_server"
        ),
        CheckConstraint(
            "callback_token_ciphertext IS NULL OR callback_server IS NOT NULL", "callback_token"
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
    # Those of capabilities.MANAGED that ZAP can install or update, in the same form. NULL:
    # ZAP could not read its marketplace.
    add_on_updates: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB(none_as_null=True))
    # The last installation, running or ended: see add_ons.py.
    add_ons_change: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))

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

    # The same for zap_scan_policies.
    policies_sync_attempted_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    policies_sync_error: Mapped[str | None] = mapped_column(String(300))
    policies_synced_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    policies_added: Mapped[int | None]
    policies_modified: Mapped[int | None]
    policies_unavailable: Mapped[int | None]
    policies_zap_version: Mapped[str | None] = mapped_column(String(40))
    # Of the add-ons and their versions: they bring the policies and the rules.
    policies_add_ons_hash: Mapped[str | None] = mapped_column(String(64))

    # The server that an attack may ask the application to call: see callbacks.py.
    callback_service: Mapped[ZapCallbackService] = mapped_column(
        Enum(ZapCallbackService, name="zap_callback_service"), server_default=text("'PRIVATE'")
    )
    # Where the application reaches ZAP. NULL: nobody said, so its service is not used.
    callback_address: Mapped[str | None] = mapped_column(String(253))
    callback_port: Mapped[int | None]
    # The public one, and its encrypted token when it wants one.
    callback_server: Mapped[str | None] = mapped_column(String(300))
    callback_token_ciphertext: Mapped[str | None] = mapped_column(Text)

    # What a scan changed in ZAP and has not put back yet: see borrowing.py. ZAP is not
    # used for anything else meanwhile. NULL: it is clean.
    borrowed: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))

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
        self.add_on_updates = self.add_ons_change = None
        self.last_success_at = self.last_failure_at = self.borrowed = None
        self.callback_address = self.callback_port = None
        # The rules stay until the next synchronization replaces them.
        self.rules_sync_attempted_at = self.rules_synced_at = self.rules_sync_error = None
        self.rules_added = self.rules_modified = self.rules_unavailable = None
        self.rules_zap_version = self.rules_documentation_version = None
        # So do the policies.
        self.policies_sync_attempted_at = self.policies_synced_at = None
        self.policies_sync_error = self.policies_zap_version = self.policies_add_ons_hash = None
        self.policies_added = self.policies_modified = self.policies_unavailable = None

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


class ZapScanPolicy(Base):
    """An active scan policy found in ZAP, which knows it by its name.

    A policy that disappears from ZAP stays, with `unavailable_at`, like a rule.
    """

    __tablename__ = "zap_scan_policies"
    __table_args__ = (
        CheckConstraint("(source = 'UNKNOWN') = (source_name IS NULL)", "source"),
        CheckConstraint("jsonb_typeof(rules_config) = 'array'", "rules_config"),
        CheckConstraint("configuration_hash ~ '^[0-9a-f]{64}$'", "configuration_hash"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    name: Mapped[str] = mapped_column(String(255), unique=True)
    # From the official documentation. NULL: ZAP describes no policy.
    description: Mapped[str | None] = mapped_column(Text)
    source: Mapped[ZapPolicySource] = mapped_column(Enum(ZapPolicySource, name="zap_policy_source"))
    # The add-on or the image that ships it.
    source_name: Mapped[str | None] = mapped_column(String(100))

    # A list of PolicyRule, by plugin_id. Everything else about a rule is in zap_rules.
    rules_config: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    configuration_hash: Mapped[str] = mapped_column(String(64))

    zap_version: Mapped[str] = mapped_column(String(40))
    last_synced_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    # NULL: ZAP has it.
    unavailable_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    available: Mapped[bool] = mapped_column(Computed("unavailable_at IS NULL", persisted=True))
    created_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    # Of the policy itself: finding it unchanged does not touch it.
    updated_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
