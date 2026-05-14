from fastapi import APIRouter, Depends, status

from app.core.database import get_database
from app.core.dependencies import require_org_admin, require_super_admin
from app.schemas.admin_schema import (
    AdminStatsResponse,
    CompanyCreateRequest,
    CompanyUpdateRequest,
    ResetPasswordRequest,
    UserCreateRequest,
    UserUpdateRequest,
)
from app.services.admin_service import AdminService

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _svc() -> AdminService:
    return AdminService(get_database())


@router.get("/stats", response_model=AdminStatsResponse)
async def admin_stats(_: dict = Depends(require_super_admin)):
    data = await _svc().stats()
    return {"success": True, **data}


@router.get("/companies", response_model=dict)
async def list_companies(
    search: str | None = None,
    current_user: dict = Depends(require_org_admin),
):
    items = await _svc().list_companies(actor=current_user, search=search)
    return {"success": True, "items": items}


@router.post(
    "/companies",
    response_model=dict,
    status_code=status.HTTP_201_CREATED,
)
async def create_company(
    payload: CompanyCreateRequest,
    admin: dict = Depends(require_super_admin),
):
    company = await _svc().create_company(payload, actor=admin)
    return {"success": True, "company": company}


@router.put("/companies/{company_id}", response_model=dict)
async def update_company(
    company_id: str,
    payload: CompanyUpdateRequest,
    admin: dict = Depends(require_super_admin),
):
    company = await _svc().update_company(company_id, payload, actor=admin)
    return {"success": True, "company": company}


@router.put("/companies/{company_id}/toggle-active", response_model=dict)
async def toggle_company(
    company_id: str,
    admin: dict = Depends(require_super_admin),
):
    company = await _svc().toggle_company_active(company_id, actor=admin)
    return {"success": True, "company": company}


@router.get("/users", response_model=dict)
async def list_users(
    search: str | None = None,
    company_id: str | None = None,
    role: str | None = None,
    current_user: dict = Depends(require_org_admin),
):
    items = await _svc().list_users(
        actor=current_user,
        search=search,
        company_id=company_id,
        role=role,
    )
    return {"success": True, "items": items}


@router.post(
    "/users",
    response_model=dict,
    status_code=status.HTTP_201_CREATED,
)
async def create_user(
    payload: UserCreateRequest,
    current_user: dict = Depends(require_org_admin),
):
    user = await _svc().create_user(payload, actor=current_user)
    return {"success": True, "user": user}


@router.put("/users/{user_id}", response_model=dict)
async def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    current_user: dict = Depends(require_org_admin),
):
    user = await _svc().update_user(user_id, payload, actor=current_user)
    return {"success": True, "user": user}


@router.put("/users/{user_id}/reset-password", response_model=dict)
async def reset_password(
    user_id: str,
    payload: ResetPasswordRequest,
    current_user: dict = Depends(require_org_admin),
):
    return await _svc().reset_password(user_id, payload.new_password, actor=current_user)


@router.put("/users/{user_id}/toggle-status", response_model=dict)
async def toggle_user_status(
    user_id: str,
    current_user: dict = Depends(require_org_admin),
):
    user = await _svc().toggle_user_status(user_id, actor=current_user)
    return {"success": True, "user": user}


@router.delete("/users/{user_id}", response_model=dict)
async def delete_user(
    user_id: str,
    current_user: dict = Depends(require_org_admin),
):
    return await _svc().delete_user(user_id, actor=current_user)


@router.get("/analytics/overview", summary="Admin analytics overview")
async def admin_analytics_overview(_: dict = Depends(require_super_admin)):
    data = await _svc().analytics_overview()
    return {"success": True, **data}
