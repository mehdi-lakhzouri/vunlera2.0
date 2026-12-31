"""Administration of the LLM providers. backend-next only lets an ADMIN in."""

from fastapi import APIRouter

from app.modules.ai_settings import models, ollama, policy, profiles, providers, usage

router = APIRouter(prefix="/ai")
for part in (providers, models, ollama, profiles, policy, usage):
    router.include_router(part.router)
