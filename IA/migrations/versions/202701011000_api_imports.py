"""The description of an API that a scan calls: its choice, its file, its step

Revision ID: 0029_api_imports
Revises: 0028_zap_callbacks
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0029_api_imports"
down_revision: str | None = "0028_zap_callbacks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_FORMAT = postgresql.ENUM("OPENAPI", "GRAPHQL", "SOAP", name="api_format", create_type=False)
_DESCRIPTION = "(api_import ->> 'descriptionId')::uuid"


def _without(table: str, column: str, name: str, value: str) -> None:
    """PostgreSQL cannot remove a value from a type."""
    rows = op.get_bind().execute(sa.text(f"SELECT unnest(enum_range(NULL::{name}))::text"))
    values = ", ".join(f"'{kept}'" for kept in rows.scalars() if kept != value)
    op.execute(f"ALTER TYPE {name} RENAME TO {name}_old")
    op.execute(f"CREATE TYPE {name} AS ENUM ({values})")
    op.execute(
        f"ALTER TABLE {table} ALTER COLUMN {column} TYPE {name} USING {column}::text::{name}"
    )
    op.execute(f"DROP TYPE {name}_old")


def upgrade() -> None:
    _FORMAT.create(op.get_bind())
    op.create_table(
        "scan_api_descriptions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column[str]("format", _FORMAT, nullable=False),
        sa.Column("file_name", sa.String(200), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scan_api_descriptions")),
    )
    op.create_index("ix_scan_api_descriptions_target_id", "scan_api_descriptions", ["target_id"])
    op.add_column(
        "scans", sa.Column("api_import", postgresql.JSONB(none_as_null=True), nullable=True)
    )
    op.add_column(
        "scans",
        sa.Column(
            "api_description_id",
            sa.Uuid(),
            sa.Computed(_DESCRIPTION, persisted=True),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        op.f("fk_scans_api_description_id_scan_api_descriptions"),
        "scans",
        "scan_api_descriptions",
        ["api_description_id"],
        ["id"],
    )
    op.create_index("ix_scans_api_description_id", "scans", ["api_description_id"])
    op.execute("ALTER TYPE scan_step ADD VALUE 'API_IMPORT' AFTER 'AJAX_SPIDER'")
    op.execute("ALTER TYPE scan_resource_source ADD VALUE 'API_IMPORT'")
    op.execute("ALTER TYPE scan_error ADD VALUE 'API_IMPORT_FAILED' AFTER 'BROWSER_UNAVAILABLE'")


def downgrade() -> None:
    # Nobody would know what found them.
    op.execute("DELETE FROM scan_resources WHERE source = 'API_IMPORT'")
    op.execute("UPDATE scans SET step = NULL WHERE step = 'API_IMPORT'")
    op.execute("UPDATE scans SET error = 'ZAP_ERROR' WHERE error = 'API_IMPORT_FAILED'")
    _without("scan_resources", "source", "scan_resource_source", "API_IMPORT")
    _without("scans", "step", "scan_step", "API_IMPORT")
    _without("scans", "error", "scan_error", "API_IMPORT_FAILED")
    op.drop_column("scans", "api_description_id")
    op.drop_column("scans", "api_import")
    op.drop_table("scan_api_descriptions")
    _FORMAT.drop(op.get_bind())
