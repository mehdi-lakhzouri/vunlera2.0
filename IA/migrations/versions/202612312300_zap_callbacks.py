"""The server that an attack may ask the application to call back

Revision ID: 0028_zap_callbacks
Revises: 0027_auto_analysis
"""

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0028_zap_callbacks"
down_revision: str | None = "0027_auto_analysis"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SERVICE = postgresql.ENUM(
    "OFF", "PRIVATE", "PUBLIC", name="zap_callback_service", create_type=False
)
_COLUMNS: tuple[sa.Column[Any], ...] = (
    # PRIVATE without an address: nothing changes until an ADMIN gives it.
    sa.Column("callback_service", _SERVICE, server_default="PRIVATE", nullable=False),
    sa.Column("callback_address", sa.String(253), nullable=True),
    sa.Column("callback_port", sa.Integer(), nullable=True),
    sa.Column("callback_server", sa.String(300), nullable=True),
    sa.Column("callback_token_ciphertext", sa.Text(), nullable=True),
)
_CHECKS = {
    "callback_address": "(callback_address IS NULL) = (callback_port IS NULL)",
    "callback_port": "callback_port BETWEEN 1 AND 65535",
    "callback_server": "callback_service <> 'PUBLIC' OR callback_server IS NOT NULL",
    "callback_token": "callback_token_ciphertext IS NULL OR callback_server IS NOT NULL",
}


def upgrade() -> None:
    _SERVICE.create(op.get_bind())
    for column in _COLUMNS:
        op.add_column("zap_settings", column.copy())
    for name, condition in _CHECKS.items():
        op.create_check_constraint(op.f(f"ck_zap_settings_{name}"), "zap_settings", condition)


def downgrade() -> None:
    for name in _CHECKS:
        op.drop_constraint(op.f(f"ck_zap_settings_{name}"), "zap_settings", type_="check")
    for column in _COLUMNS:
        op.drop_column("zap_settings", column.name)
    _SERVICE.drop(op.get_bind())
