"""The AJAX spider runs: its step, and the pages that it found first

Revision ID: 0026_ajax_spider
Revises: 0025_zap_add_ons
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0026_ajax_spider"
down_revision: str | None = "0025_zap_add_ons"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STEPS_BEFORE = (
    "PREPARING",
    "SIGNING_IN",
    "TRADITIONAL_SPIDER",
    "CLIENT_SPIDER",
    "PASSIVE_SCAN",
    "ACTIVE_SCAN",
    "COLLECTING",
    "CLEANING",
)
_SOURCES_BEFORE = ("TRADITIONAL_SPIDER", "CLIENT_SPIDER")


def _go_back(table: str, column: str, name: str, values: tuple[str, ...]) -> None:
    op.execute(f"ALTER TYPE {name} RENAME TO {name}_old")
    op.execute(f"CREATE TYPE {name} AS ENUM ({', '.join(f"'{value}'" for value in values)})")
    op.execute(
        f"ALTER TABLE {table} ALTER COLUMN {column} TYPE {name} USING {column}::text::{name}"
    )
    op.execute(f"DROP TYPE {name}_old")


def upgrade() -> None:
    op.execute("ALTER TYPE scan_step ADD VALUE 'AJAX_SPIDER' AFTER 'CLIENT_SPIDER'")
    op.execute("ALTER TYPE scan_resource_source ADD VALUE 'AJAX_SPIDER'")


def downgrade() -> None:
    # The closest: a browser found them.
    op.execute("UPDATE scan_resources SET source = 'CLIENT_SPIDER' WHERE source = 'AJAX_SPIDER'")
    op.execute("UPDATE scans SET step = NULL WHERE step = 'AJAX_SPIDER'")
    _go_back("scan_resources", "source", "scan_resource_source", _SOURCES_BEFORE)
    _go_back("scans", "step", "scan_step", _STEPS_BEFORE)
