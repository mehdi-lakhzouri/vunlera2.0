"""How ZAP signs in to a target, and the tests that prove it

Revision ID: 0007_auth_profiles
Revises: 0006_zap_scan_policies
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_auth_profiles"
down_revision: str | None = "0006_zap_scan_policies"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TIMESTAMP = sa.DateTime(timezone=True)
_JSON = postgresql.JSONB(astext_type=sa.Text())
_NOW = sa.text("now()")
_NEW_ID = sa.text("gen_random_uuid()")
_ACTIVE = "status IN ('QUEUED', 'RUNNING')"

_METHOD = sa.Enum("BROWSER", "HTTP", "FORM", "JSON", "MANUAL", "AI_ASSISTED", name="auth_method")
_STATUS = sa.Enum(
    "QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "TIMED_OUT", name="auth_test_status"
)
_STEP = sa.Enum("PREPARING", "CHECKING_ANONYMOUS", "SIGNING_IN", "VERIFYING", name="auth_test_step")
_VERDICT = sa.Enum("VERIFIED", "FAILED", "INCONCLUSIVE", name="auth_test_verdict")
_REASON = sa.Enum(
    "LOGIN_FAILED",
    "IDENTITY_MISMATCH",
    "CHALLENGE",
    "OUT_OF_SCOPE",
    "PROOF_IS_PUBLIC",
    "PREVIOUS_SESSION_ACTIVE",
    "NOT_ALLOWED",
    "AUTHORIZATION_EXPIRED",
    "CREDENTIALS_UNREADABLE",
    "ZAP_BUSY",
    "ZAP_IN_USE",
    "ZAP_ERROR",
    "TARGET_UNREACHABLE",
    "AI_UNAVAILABLE",
    "SCRIPT_REFUSED",
    "WORKER_LOST",
    "TIMED_OUT",
    "INTERNAL_ERROR",
    name="auth_test_reason",
)


def upgrade() -> None:
    op.create_table(
        "auth_profiles",
        sa.Column("id", sa.Uuid(), server_default=_NEW_ID, nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=80), nullable=False),
        sa.Column("test_identity", sa.String(length=160), nullable=False),
        sa.Column("method", _METHOD, nullable=False),
        sa.Column("configuration", _JSON, nullable=False),
        sa.Column("verification", _JSON, nullable=False),
        sa.Column("credential_ciphertext", sa.Text(), nullable=True),
        sa.Column("credentials_updated_at", _TIMESTAMP, nullable=True),
        sa.Column("revision", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("script_content", sa.Text(), nullable=True),
        sa.Column("script_hash", sa.String(length=64), nullable=True),
        sa.Column("script_generated_at", _TIMESTAMP, nullable=True),
        sa.Column("script_approved_at", _TIMESTAMP, nullable=True),
        sa.Column("script_approved_by", sa.Uuid(), nullable=True),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("archived_at", _TIMESTAMP, nullable=True),
        sa.Column("deleted_at", _TIMESTAMP, nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.Column("updated_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.CheckConstraint("revision > 0", name=op.f("ck_auth_profiles_revision")),
        sa.CheckConstraint(
            "configuration ->> 'method' = method::text", name=op.f("ck_auth_profiles_configuration")
        ),
        sa.CheckConstraint(
            "script_content IS NULL OR method = 'AI_ASSISTED'",
            name=op.f("ck_auth_profiles_script_method"),
        ),
        sa.CheckConstraint(
            "(script_content IS NULL) = (script_hash IS NULL)"
            " AND (script_content IS NULL) = (script_generated_at IS NULL)"
            " AND (script_approved_at IS NULL OR script_content IS NOT NULL)",
            name=op.f("ck_auth_profiles_script"),
        ),
        sa.CheckConstraint(
            "(credential_ciphertext IS NULL) = (credentials_updated_at IS NULL)",
            name=op.f("ck_auth_profiles_credentials"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_profiles")),
    )
    op.create_index("ix_auth_profiles_project_id", "auth_profiles", ["project_id"])
    op.create_index(
        "uq_auth_profiles_name",
        "auth_profiles",
        ["target_id", sa.literal_column("lower(name)")],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_table(
        "auth_profile_tests",
        sa.Column("id", sa.Uuid(), server_default=_NEW_ID, nullable=False),
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("profile_revision", sa.Integer(), nullable=False),
        sa.Column("scope_revision", sa.Integer(), nullable=False),
        sa.Column("allowed_origins", _JSON, nullable=False),
        sa.Column("authorized_until", _TIMESTAMP, nullable=False),
        sa.Column("status", _STATUS, server_default="QUEUED", nullable=False),
        sa.Column("step", _STEP, nullable=True),
        sa.Column("verdict", _VERDICT, nullable=True),
        sa.Column("reason", _REASON, nullable=True),
        sa.Column("observations", _JSON, nullable=True),
        sa.Column("zap_fingerprint", sa.String(length=64), nullable=True),
        sa.Column("cancel_requested_at", _TIMESTAMP, nullable=True),
        sa.Column("requested_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", _TIMESTAMP, server_default=_NOW, nullable=False),
        sa.Column("started_at", _TIMESTAMP, nullable=True),
        sa.Column("finished_at", _TIMESTAMP, nullable=True),
        sa.CheckConstraint(
            "(verdict IS NOT NULL) = (status = 'SUCCEEDED')",
            name=op.f("ck_auth_profile_tests_verdict"),
        ),
        sa.CheckConstraint(
            "(verdict = 'VERIFIED') = (reason IS NULL)", name=op.f("ck_auth_profile_tests_reason")
        ),
        sa.CheckConstraint(
            f"(finished_at IS NULL) = ({_ACTIVE})", name=op.f("ck_auth_profile_tests_finished")
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["auth_profiles.id"],
            name=op.f("fk_auth_profile_tests_profile_id_auth_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_profile_tests")),
    )
    op.create_index(
        "ix_auth_profile_tests_profile_id_created_at",
        "auth_profile_tests",
        ["profile_id", "created_at"],
    )
    op.create_index(
        "uq_auth_profile_tests_active",
        "auth_profile_tests",
        ["profile_id"],
        unique=True,
        postgresql_where=sa.text(_ACTIVE),
    )


def downgrade() -> None:
    op.drop_table("auth_profile_tests")
    op.drop_table("auth_profiles")
    for kind in (
        "auth_method",
        "auth_test_status",
        "auth_test_step",
        "auth_test_verdict",
        "auth_test_reason",
    ):
        op.execute(f"DROP TYPE {kind}")
