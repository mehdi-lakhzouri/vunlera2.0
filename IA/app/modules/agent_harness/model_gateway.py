"""The only way for a workflow to reach a language model."""

from dataclasses import dataclass, replace
from typing import Self

from pydantic import BaseModel

from app.ai.enums import ProfileName
from app.ai.schemas.llm import RunLimits, RunUsage
from app.ai.service import LlmService, Origin
from app.core.config import Settings
from app.core.logging import get_logger
from app.modules.agent_harness.tables import AgentRun
from app.modules.context.builder import ContextBuilder
from app.modules.context.contracts import Context
from app.modules.skills.registry import SkillsRegistry, get_registry
from app.modules.skills.schemas import SkillRef
from app.modules.tracing.enums import SpanKind
from app.modules.tracing.recorder import span

logger = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class Answer[T: BaseModel]:
    value: T
    # The blocks that the model did not get, by their label: the answer cannot rely on them.
    left_out: frozenset[str]


@dataclass(frozen=True, slots=True)
class ModelGateway:
    """Calls the LLM service in the name of one run, within its limits.

    The service picks the model, redacts, retries, falls back, and holds the budgets. A
    workflow names a profile and never sees more than the validated answer. It names its
    skill too: no model chooses one.
    """

    llm: LlmService
    origin: Origin
    limits: RunLimits
    skills: SkillsRegistry
    # Whether a provider outside may read confidential data.
    cloud_confidential_data: bool

    @classmethod
    def of(
        cls, llm: LlmService, run: AgentRun, settings: Settings, calls: int, output_tokens: int
    ) -> Self:
        return cls(
            llm,
            Origin(project_id=run.project_id, user_id=run.requested_by),
            RunLimits(run.id, calls, output_tokens),
            get_registry(),
            settings.agent_cloud_confidential_data,
        )

    def select_skill(self, name: str) -> SkillRef:
        """What a workflow keeps in its state: which skill it is, not its instructions."""
        return self.skills.get(name).ref

    async def ask[T: BaseModel](self, profile: ProfileName, context: Context, schema: type[T]) -> T:
        return (await self.answer(profile, context, schema)).value

    async def answer[T: BaseModel](
        self, profile: ProfileName, context: Context, schema: type[T]
    ) -> Answer[T]:
        """The skill is read again for each call, and refused if it is not the one of `context`."""
        local_only = context.is_confidential and not self.cloud_confidential_data
        with span(
            SpanKind.MODEL,
            profile.value,
            profile=profile,
            answer_format=schema.__name__,
            local_only=local_only,
        ) as call:
            skill = self._activate(context.skill) if context.skill else None
            builder = ContextBuilder(context, skill)
            result = await self.llm.complete_structured(
                profile,
                builder,
                schema,
                replace(self.origin, span_id=call.reference),
                self.limits,
                local_only=local_only,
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
        return Answer(result.output, builder.left_out)

    async def spent(self) -> RunUsage:
        """By the run so far, whatever the crashes and the answers."""
        return await self.llm.spent(self.limits.run_id)

    def _activate(self, ref: SkillRef) -> str:
        with span(SpanKind.SKILL, ref.name, version=ref.version, sha256=ref.sha256):
            skill = self.skills.activate(ref)
        logger.info(
            "Skill activated",
            event_type="agent.skill_activated",
            skill=ref.name,
            skill_version=ref.version,
            skill_sha256=ref.sha256,
            instruction_bytes=skill.info.instruction_bytes,
        )
        return skill.instructions
