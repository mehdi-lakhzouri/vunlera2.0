"""Whether the models of a profile think before they answer

The profiles that exist keep what they do today: DEFAULT sends nothing to the provider.

Revision ID: 0017_thinking_mode
Revises: 0016_agent_checkpoints
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_thinking_mode"
down_revision: str | None = "0016_agent_checkpoints"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_MODE = sa.Enum("DEFAULT", "ENABLED", "DISABLED", name="ai_thinking_mode")


def upgrade() -> None:
    _MODE.create(op.get_bind())
    op.add_column(
        "ai_model_profiles",
        sa.Column("thinking_mode", _MODE, server_default="DEFAULT", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("ai_model_profiles", "thinking_mode")
    _MODE.drop(op.get_bind())
