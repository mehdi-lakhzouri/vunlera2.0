"""The only way for a workflow to reach a language model."""

from dataclasses import dataclass
from typing import Self

from pydantic import BaseModel

from app.ai.enums import ProfileName
from app.ai.schemas.llm import Message, RunLimits
from app.ai.service import LlmService, Origin
from app.core.config import Settings
from app.core.logging import get_logger
from app.modules.agent_harness.tables import AgentRun

logger = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class ModelGateway:
    """Calls the LLM service in the name of one run, within its limits.

    The service picks the model, redacts, retries, falls back, and holds the budgets. A
    workflow names a profile and never sees more than the validated answer.
    """

    llm: LlmService
    origin: Origin
    limits: RunLimits

    @classmethod
    def of(cls, llm: LlmService, run: AgentRun, settings: Settings) -> Self:
        return cls(
            llm,
            Origin(project_id=run.project_id, user_id=run.requested_by),
            RunLimits(run.id, settings.agent_max_llm_calls, settings.agent_max_output_tokens),
        )

    async def ask[T: BaseModel](
        self, profile: ProfileName, instructions: str, content: str, schema: type[T]
    ) -> T:
        """`content` is data, whoever wrote it: only `instructions` tell what to do."""
        messages = [
            Message(role="system", content=instructions),
            Message(role="user", content=content),
        ]
        result = await self.llm.complete_structured(
            profile, messages, schema, self.origin, self.limits
        )
        logger.info(
            "The model answered",
            event_type="agent.model_answered",
            profile=profile.value,
            input_tokens=result.usage.input_tokens if result.usage else None,
            output_tokens=result.usage.output_tokens if result.usage else None,
            cost_usd=str(result.cost_usd),
            fallback_used=result.fallback_used,
        )
        return result.output
