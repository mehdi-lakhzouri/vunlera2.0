"""What ZAP offers for the add-ons of Vunlera, and the last installation

Revision ID: 0025_zap_add_ons
Revises: 0024_policy_not_written
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0025_zap_add_ons"
down_revision: str | None = "0024_policy_not_written"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("zap_settings", sa.Column("add_on_updates", JSONB(), nullable=True))
    op.add_column("zap_settings", sa.Column("add_ons_change", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("zap_settings", "add_ons_change")
    op.drop_column("zap_settings", "add_on_updates")
