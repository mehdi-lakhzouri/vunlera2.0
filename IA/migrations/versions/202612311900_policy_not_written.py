"""ZAP did not take the policy that a scan wrote: no longer told as a changed policy

No row is changed.

Revision ID: 0024_policy_not_written
Revises: 0023_finding_reviews
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0024_policy_not_written"
down_revision: str | None = "0023_finding_reviews"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_BEFORE = (
    "CONFIGURATION_ALTERED",
    "NOT_ALLOWED",
    "ZAP_BUSY",
    "ZAP_IN_USE",
    "ZAP_NOT_CLEAN",
    "TARGET_UNREACHABLE",
    "POLICY_CHANGED",
    "SIGN_IN_FAILED",
    "SESSION_LOST",
    "AUTHORIZATION_EXPIRED",
    "BROWSER_UNAVAILABLE",
    "OUT_OF_SCOPE",
    "ANALYSIS_UNFINISHED",
    "STOP_NOT_CONFIRMED",
    "ZAP_ERROR",
    "WORKER_LOST",
    "INTERNAL_ERROR",
)


def upgrade() -> None:
    op.execute("ALTER TYPE scan_error ADD VALUE 'POLICY_NOT_WRITTEN' AFTER 'POLICY_CHANGED'")


def downgrade() -> None:
    op.execute("UPDATE scans SET error = 'POLICY_CHANGED' WHERE error = 'POLICY_NOT_WRITTEN'")
    op.execute("ALTER TYPE scan_error RENAME TO scan_error_old")
    op.execute(f"CREATE TYPE scan_error AS ENUM ({', '.join(f"'{name}'" for name in _BEFORE)})")
    op.execute("ALTER TABLE scans ALTER COLUMN error TYPE scan_error USING error::text::scan_error")
    op.execute("DROP TYPE scan_error_old")
