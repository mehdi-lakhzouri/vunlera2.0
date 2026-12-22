"""Drop ai_policies.allowed_provider_ids

With one global policy it repeated ai_providers.enabled: the same administrators
changed it, and it refused the same calls.

Revision ID: 0003_drop_allowed_providers
Revises: 0002_llm_providers
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_drop_allowed_providers"
down_revision: str | None = "0002_llm_providers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("ai_policies", "allowed_provider_ids")


def downgrade() -> None:
    op.add_column(
        "ai_policies",
        sa.Column("allowed_provider_ids", postgresql.ARRAY(sa.Uuid()), nullable=True),
    )
