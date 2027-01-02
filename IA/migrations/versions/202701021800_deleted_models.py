"""A model can be deleted, while what it consumed still counts

Revision ID: 0031_deleted_models
Revises: 0030_zap_alert_ids
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0031_deleted_models"
down_revision: str | None = "0030_zap_alert_ids"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("ai_models", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.drop_constraint(op.f("uq_ai_models_provider_id"), "ai_models", type_="unique")
    op.create_index(
        "uq_ai_models_registered",
        "ai_models",
        ["provider_id", "model_identifier"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    # Fails when a deleted model was registered again: one of the two has to go first.
    op.drop_index("uq_ai_models_registered", table_name="ai_models")
    op.create_unique_constraint(
        op.f("uq_ai_models_provider_id"), "ai_models", ["provider_id", "model_identifier"]
    )
    op.drop_column("ai_models", "deleted_at")
