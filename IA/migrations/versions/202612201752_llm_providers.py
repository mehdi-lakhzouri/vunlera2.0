"""LLM providers, models, profiles, usage and policy

The "global" policy starts with low limits: an administrator raises them on purpose.

Revision ID: 0002_llm_providers
Revises: 0001_baseline
Create Date: 2026-12-20 17:52:32.308861+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_llm_providers"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ai_policies",
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=True),
        sa.Column("daily_budget_usd", sa.Numeric(precision=14, scale=6), nullable=False),
        sa.Column("monthly_budget_usd", sa.Numeric(precision=14, scale=6), nullable=False),
        sa.Column("max_tokens_per_request", sa.Integer(), nullable=False),
        sa.Column("max_requests_per_minute", sa.Integer(), nullable=False),
        sa.Column("max_concurrent_requests", sa.Integer(), nullable=False),
        sa.Column("allowed_provider_ids", postgresql.ARRAY(sa.Uuid()), nullable=True),
        sa.Column("fallback_enabled", sa.Boolean(), nullable=False),
        sa.Column("sensitive_data_redaction", sa.Boolean(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "daily_budget_usd >= 0 AND monthly_budget_usd >= 0", name=op.f("ck_ai_policies_budgets")
        ),
        sa.CheckConstraint(
            "max_tokens_per_request > 0 AND max_requests_per_minute > 0"
            " AND max_concurrent_requests > 0",
            name=op.f("ck_ai_policies_limits"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_policies")),
        sa.UniqueConstraint("name", name=op.f("uq_ai_policies_name")),
    )
    op.create_table(
        "ai_providers",
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column(
            "provider_type",
            sa.Enum("OPENAI", "ANTHROPIC", "GEMINI", "XAI", name="ai_provider_type"),
            nullable=False,
        ),
        sa.Column("base_url", sa.String(length=500), nullable=True),
        sa.Column("credential_ciphertext", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "status",
            sa.Enum("UNTESTED", "CONNECTED", "FAILED", name="ai_provider_status"),
            server_default="UNTESTED",
            nullable=False,
        ),
        sa.Column("last_tested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=40), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_providers")),
        sa.UniqueConstraint("name", name=op.f("uq_ai_providers_name")),
    )
    op.create_table(
        "ai_models",
        sa.Column("provider_id", sa.Uuid(), nullable=False),
        sa.Column("model_identifier", sa.String(length=160), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=True),
        sa.Column("model_type", sa.Enum("CHAT", "EMBEDDING", name="ai_model_type"), nullable=False),
        sa.Column("context_window", sa.Integer(), nullable=False),
        sa.Column("max_output_tokens", sa.Integer(), nullable=True),
        sa.Column("capabilities", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("input_cost_per_million", sa.Numeric(precision=12, scale=6), nullable=False),
        sa.Column("output_cost_per_million", sa.Numeric(precision=12, scale=6), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("context_window > 0", name=op.f("ck_ai_models_context_window")),
        sa.CheckConstraint(
            "input_cost_per_million >= 0 AND output_cost_per_million >= 0",
            name=op.f("ck_ai_models_costs"),
        ),
        sa.CheckConstraint("max_output_tokens > 0", name=op.f("ck_ai_models_max_output_tokens")),
        sa.ForeignKeyConstraint(
            ["provider_id"], ["ai_providers.id"], name=op.f("fk_ai_models_provider_id_ai_providers")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_models")),
        sa.UniqueConstraint(
            "provider_id", "model_identifier", name=op.f("uq_ai_models_provider_id")
        ),
    )
    op.create_table(
        "ai_model_profiles",
        sa.Column(
            "name",
            sa.Enum("FAST", "REASONING", "REPORTING", "EMBEDDING", name="ai_profile_name"),
            nullable=False,
        ),
        sa.Column("description", sa.String(length=500), nullable=True),
        sa.Column("primary_model_id", sa.Uuid(), nullable=False),
        sa.Column("fallback_model_id", sa.Uuid(), nullable=True),
        sa.Column("temperature", sa.Numeric(precision=3, scale=2), nullable=True),
        sa.Column("max_output_tokens", sa.Integer(), nullable=True),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False),
        sa.Column("max_retries", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "fallback_model_id <> primary_model_id",
            name=op.f("ck_ai_model_profiles_distinct_fallback"),
        ),
        sa.CheckConstraint(
            "timeout_seconds > 0 AND max_retries >= 0", name=op.f("ck_ai_model_profiles_bounds")
        ),
        sa.ForeignKeyConstraint(
            ["fallback_model_id"],
            ["ai_models.id"],
            name=op.f("fk_ai_model_profiles_fallback_model_id_ai_models"),
        ),
        sa.ForeignKeyConstraint(
            ["primary_model_id"],
            ["ai_models.id"],
            name=op.f("fk_ai_model_profiles_primary_model_id_ai_models"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_model_profiles")),
        sa.UniqueConstraint("name", name=op.f("uq_ai_model_profiles_name")),
    )
    op.create_table(
        "ai_usage_logs",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("correlation_id", sa.String(length=64), nullable=False),
        sa.Column("attempt_number", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("provider_id", sa.Uuid(), nullable=False),
        sa.Column("model_id", sa.Uuid(), nullable=False),
        sa.Column("profile_id", sa.Uuid(), nullable=True),
        sa.Column("input_tokens", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("output_tokens", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "total_tokens",
            sa.Integer(),
            sa.Computed("input_tokens + output_tokens", persisted=True),
            nullable=False,
        ),
        sa.Column("estimated_cost_usd", sa.Numeric(precision=14, scale=6), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("PENDING", "SUCCEEDED", "FAILED", name="ai_usage_status"),
            nullable=False,
        ),
        sa.Column("error_code", sa.String(length=40), nullable=True),
        sa.Column("fallback_used", sa.Boolean(), nullable=False),
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["model_id"], ["ai_models.id"], name=op.f("fk_ai_usage_logs_model_id_ai_models")
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["ai_model_profiles.id"],
            name=op.f("fk_ai_usage_logs_profile_id_ai_model_profiles"),
        ),
        sa.ForeignKeyConstraint(
            ["provider_id"],
            ["ai_providers.id"],
            name=op.f("fk_ai_usage_logs_provider_id_ai_providers"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_usage_logs")),
    )
    op.create_index("ix_ai_usage_logs_created_at", "ai_usage_logs", ["created_at"], unique=False)
    op.execute("""
        INSERT INTO ai_policies (
            name, description, daily_budget_usd, monthly_budget_usd, max_tokens_per_request,
            max_requests_per_minute, max_concurrent_requests, fallback_enabled,
            sensitive_data_redaction, enabled
        ) VALUES ('global', 'Applies to every LLM call.', 5, 50, 50000, 30, 4, true, true, true)
    """)


def downgrade() -> None:
    op.drop_index("ix_ai_usage_logs_created_at", table_name="ai_usage_logs")
    op.drop_table("ai_usage_logs")
    op.drop_table("ai_model_profiles")
    op.drop_table("ai_models")
    op.drop_table("ai_providers")
    op.drop_table("ai_policies")
    # Dropping a table leaves its enum types behind.
    for name in (
        "ai_usage_status",
        "ai_profile_name",
        "ai_model_type",
        "ai_provider_status",
        "ai_provider_type",
    ):
        op.execute(f"DROP TYPE {name}")
