from fastapi import APIRouter, Depends

from app.api.v1 import health, identity
from app.core.security import require_service
from app.integrations.zap.policies.router import router as zap_policies_router
from app.integrations.zap.router import router as zap_router
from app.integrations.zap.rules.router import router as zap_rules_router
from app.modules.agent_harness.router import router as agent_runs_router
from app.modules.ai_settings.router import router as ai_settings_router
from app.modules.auth_profiles.router import router as auth_profiles_router
from app.modules.findings.router import router as findings_router
from app.modules.knowledge.router import router as knowledge_router
from app.modules.scans.execution_router import router as scan_execution_router
from app.modules.scans.router import router as scans_router
from app.modules.tracing.router import router as agent_activity_router
from app.modules.validation.router import reviews as reviews_router
from app.modules.validation.router import router as validation_router

# Closed by default: a router added here needs a service token, whatever it declares.
protected = APIRouter(dependencies=[Depends(require_service)])
protected.include_router(identity.router)
protected.include_router(ai_settings_router)
protected.include_router(zap_router)
protected.include_router(zap_rules_router)
protected.include_router(zap_policies_router)
protected.include_router(auth_profiles_router)
protected.include_router(scans_router)
protected.include_router(scan_execution_router)
protected.include_router(findings_router)
protected.include_router(agent_runs_router)
protected.include_router(knowledge_router)
protected.include_router(agent_activity_router)
protected.include_router(validation_router)
protected.include_router(reviews_router)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(protected)
