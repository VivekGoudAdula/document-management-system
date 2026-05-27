from fastapi import APIRouter, Depends, Query

from app.core.database import get_database
from app.core.dependencies import get_current_user, require_company_admin_or_super
from app.models.user_model import serialize_user
from app.schemas.retention_schema import LegalHoldRequest, RetentionPolicyCreateRequest, RetentionPolicyUpdateRequest
from app.services.retention_service import RetentionService

router = APIRouter(prefix="/api/retention", tags=["Retention"])


def _svc() -> RetentionService:
    return RetentionService(get_database())


@router.get("/dashboard", summary="Retention governance dashboard")
async def retention_dashboard(current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    data = await _svc().governance_dashboard(user)
    return {"success": True, **data}


@router.post("/policies", summary="Create retention policy")
async def create_policy(
    payload: RetentionPolicyCreateRequest,
    admin: dict = Depends(require_company_admin_or_super),
):
    actor = serialize_user(admin)
    pol = await _svc().create_policy(payload, actor=actor)
    return {"success": True, "policy": pol}


@router.get("/policies", summary="List retention policies")
async def list_policies(_: dict = Depends(require_company_admin_or_super)):
    items = await _svc().list_policies()
    return {"success": True, "items": items}


@router.put("/policies/{policy_id}", summary="Update retention policy")
async def update_policy(
    policy_id: str,
    payload: RetentionPolicyUpdateRequest,
    admin: dict = Depends(require_company_admin_or_super),
):
    actor = serialize_user(admin)
    pol = await _svc().update_policy(policy_id, payload, actor=actor)
    return {"success": True, "policy": pol}


@router.post("/apply/{policy_id}", summary="Apply a retention policy now")
async def apply_policy(policy_id: str, admin: dict = Depends(require_company_admin_or_super)):
    actor = serialize_user(admin)
    result = await _svc().apply_policy(policy_id, actor=actor)
    return {"success": True, **result}


@router.post("/process", summary="Run retention engine for all auto-archive policies")
async def process_retention(admin: dict = Depends(require_company_admin_or_super)):
    actor = serialize_user(admin)
    result = await _svc().process_retention_policies(actor=actor)
    return {"success": True, **result}


@router.get("/archived", summary="List archived documents")
async def list_archived(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    restore_available: bool | None = None,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items, total = await _svc().list_archived(
        page=page,
        page_size=page_size,
        search=search,
        restore_available=restore_available,
        user=user,
    )
    return {"success": True, "items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/restore/{archived_document_id}", summary="Restore archived document to active procurement storage")
async def restore_archived(archived_document_id: str, admin: dict = Depends(require_company_admin_or_super)):
    actor = serialize_user(admin)
    data = await _svc().restore_archived(archived_document_id, actor=actor)
    return {"success": True, **data}


@router.post("/legal-hold/{document_id}", summary="Enable or disable legal hold on a procurement document")
async def legal_hold(
    document_id: str,
    payload: LegalHoldRequest,
    admin: dict = Depends(require_company_admin_or_super),
):
    actor = serialize_user(admin)
    data = await _svc().set_legal_hold(document_id, payload.enabled, actor=actor)
    return {"success": True, **data}
