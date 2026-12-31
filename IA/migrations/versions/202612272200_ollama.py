"""Register Ollama as a provider using its OpenAI-compatible endpoint.

Revision ID: 0018_ollama
Revises: 0017_thinking_mode
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0018_ollama"
down_revision: str | None = "0017_thinking_mode"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TYPE ai_provider_type ADD VALUE 'OLLAMA'")


def downgrade() -> None:
    # Older clients can still use the same local address through OpenAI.
    op.execute("UPDATE ai_providers SET provider_type = 'OPENAI' WHERE provider_type = 'OLLAMA'")
    op.execute("ALTER TYPE ai_provider_type RENAME TO ai_provider_type_old")
    op.execute("CREATE TYPE ai_provider_type AS ENUM ('OPENAI', 'ANTHROPIC', 'GEMINI', 'XAI')")
    op.execute(
        "ALTER TABLE ai_providers ALTER COLUMN provider_type TYPE ai_provider_type"
        " USING provider_type::text::ai_provider_type"
    )
    op.execute("DROP TYPE ai_provider_type_old")
