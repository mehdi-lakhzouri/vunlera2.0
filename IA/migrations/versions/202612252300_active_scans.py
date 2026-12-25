"""Active and authenticated scans, and imported reports

Revision ID: 0010_active_scans
Revises: 0009_scan_runs
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_active_scans"
down_revision: str | None = "0009_scan_runs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STEPS_BEFORE = (
    "PREPARING",
    "TRADITIONAL_SPIDER",
    "CLIENT_SPIDER",
    "PASSIVE_SCAN",
    "COLLECTING",
    "CLEANING",
)
_STEPS = (
    "PREPARING",
    "SIGNING_IN",
    "TRADITIONAL_SPIDER",
    "CLIENT_SPIDER",
    "PASSIVE_SCAN",
    "ACTIVE_SCAN",
    "COLLECTING",
    "CLEANING",
)
_ERRORS_BEFORE = (
    "CONFIGURATION_ALTERED",
    "NOT_ALLOWED",
    "ZAP_BUSY",
    "ZAP_IN_USE",
    "ZAP_NOT_CLEAN",
    "TARGET_UNREACHABLE",
    "AUTHORIZATION_EXPIRED",
    "BROWSER_UNAVAILABLE",
    "OUT_OF_SCOPE",
    "ANALYSIS_UNFINISHED",
    "STOP_NOT_CONFIRMED",
    "ZAP_ERROR",
    "WORKER_LOST",
    "INTERNAL_ERROR",
)
_ERRORS = (
    *_ERRORS_BEFORE[:6],
    "POLICY_CHANGED",
    "SIGN_IN_FAILED",
    "SESSION_LOST",
    *_ERRORS_BEFORE[6:],
)

_NOT_STARTED = "status IN ('DRAFT', 'READY')"
_NOT_VALIDATED = "status = 'DRAFT' OR imported_at IS NOT NULL"


def _validated(condition: str) -> str:
    return " AND ".join(
        f"({condition}) = ({column} IS NULL)"
        for column in ("effective_configuration", "configuration_hash", "validated_at")
    )


_CHECKS_BEFORE = {
    "validated": _validated("status = 'DRAFT'"),
    "authorized": f"(authorized_until IS NULL) = ({_NOT_STARTED})",
}
_CHECKS = {
    "validated": _validated(_NOT_VALIDATED),
    "authorized": f"(authorized_until IS NULL) = ({_NOT_STARTED} OR imported_at IS NOT NULL)",
}


def _replace_type(column: str, name: str, values: tuple[str, ...]) -> None:
    """A value added to a type cannot be used in the same transaction: a new type can."""
    op.execute(f"ALTER TYPE {name} RENAME TO {name}_old")
    op.execute(f"CREATE TYPE {name} AS ENUM ({', '.join(f"'{value}'" for value in values)})")
    op.execute(f"ALTER TABLE scans ALTER COLUMN {column} TYPE {name} USING {column}::text::{name}")
    op.execute(f"DROP TYPE {name}_old")


def _replace_checks(checks: dict[str, str]) -> None:
    for name, condition in checks.items():
        op.drop_constraint(op.f(f"ck_scans_{name}"), "scans", type_="check")
        op.create_check_constraint(op.f(f"ck_scans_{name}"), "scans", condition)


def upgrade() -> None:
    _replace_type("step", "scan_step", _STEPS)
    _replace_type("error", "scan_error", _ERRORS)
    op.add_column("scans", sa.Column("imported_at", sa.DateTime(timezone=True), nullable=True))
    _replace_checks(_CHECKS)
    op.create_check_constraint(
        op.f("ck_scans_imported"), "scans", "imported_at IS NULL OR status = 'COMPLETED'"
    )
    op.add_column("scan_alerts", sa.Column("attack", sa.String(length=600), nullable=True))


def downgrade() -> None:
    op.drop_column("scan_alerts", "attack")
    # These have no place in the earlier schema.
    op.execute("DELETE FROM scans WHERE imported_at IS NOT NULL")
    op.drop_constraint(op.f("ck_scans_imported"), "scans", type_="check")
    _replace_checks(_CHECKS_BEFORE)
    op.drop_column("scans", "imported_at")
    op.execute(
        "UPDATE scans SET error = 'ZAP_ERROR'"
        " WHERE error IN ('POLICY_CHANGED', 'SIGN_IN_FAILED', 'SESSION_LOST')"
    )
    op.execute("UPDATE scans SET step = NULL WHERE step IN ('SIGNING_IN', 'ACTIVE_SCAN')")
    _replace_type("error", "scan_error", _ERRORS_BEFORE)
    _replace_type("step", "scan_step", _STEPS_BEFORE)
