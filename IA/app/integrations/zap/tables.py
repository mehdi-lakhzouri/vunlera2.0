from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Enum, SmallInteger, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.integrations.zap.enums import ZapCheckStatus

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

    def switch(self, *, enabled: bool) -> None:
        if enabled and not self.enabled:
            self.forget_check()
        self.enabled = enabled
