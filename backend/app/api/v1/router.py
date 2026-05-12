from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.auth.routes import router as auth_router
from app.api.v1.documents.routes import router as documents_router
from app.api.v1.workflows.routes import router as workflows_router
from app.api.v1.audit.routes import router as audit_router
from app.api.v1.retention.routes import router as retention_router
from app.api.v1.search.routes import router as search_router
from app.api.v1.ai.routes import router as ai_router
from app.api.v1.analytics.routes import router as analytics_router
from app.api.v1.admin.routes import router as admin_router


router = APIRouter()
router.include_router(auth_router, prefix="/auth", tags=["auth"])
router.include_router(documents_router, prefix="/documents", tags=["documents"])
router.include_router(workflows_router, prefix="/workflows", tags=["workflows"])
router.include_router(audit_router, prefix="/audit", tags=["audit"])
router.include_router(retention_router, prefix="/retention", tags=["retention"])
router.include_router(search_router, prefix="/search", tags=["search"])
router.include_router(ai_router, prefix="/ai", tags=["ai"])
router.include_router(analytics_router, prefix="/analytics", tags=["analytics"])
router.include_router(admin_router, prefix="/admin", tags=["admin"])

