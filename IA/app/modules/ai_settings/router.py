"""Administration of the LLM providers. backend-next only lets an ADMIN in."""

from fastapi import APIRouter

from app.modules.ai_settings import models, policy, profiles, providers, usage

router = APIRouter(prefix="/ai")
for part in (providers, models, profiles, policy, usage):
    router.include_router(part.router)
