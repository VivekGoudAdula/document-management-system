"""Platform owner API — tenant onboarding and global monitoring."""

from fastapi import APIRouter, Depends, status

from app.core.database import get_database
from app.core.dependencies import require_super_admin
from app.schemas.admin_schema import OrganizationCreateRequest
from app.services.super_admin_service import SuperAdminService

router = APIRouter(prefix="/api/super-admin", tags=["Super Admin"])


def _svc() -> SuperAdminService:
    return SuperAdminService(get_database())


@router.get("/stats", response_model=dict)
async def platform_stats(_: dict = Depends(require_super_admin)):
    data = await _svc().platform_stats()
    return {"success": True, **data}


@router.get("/organizations", response_model=dict)
async def list_organizations(
    search: str | None = None,
    _: dict = Depends(require_super_admin),
):
    items = await _svc().list_organizations(search=search)
    return {"success": True, "items": items}


@router.post(
    "/organizations",
    response_model=dict,
    status_code=status.HTTP_201_CREATED,
)
async def create_organization(
    payload: OrganizationCreateRequest,
    admin: dict = Depends(require_super_admin),
):
    result = await _svc().create_organization(payload, actor=admin)
    return {"success": True, **result}


@router.get("/company-admins", response_model=dict)
async def list_company_admins(
    search: str | None = None,
    _: dict = Depends(require_super_admin),
):
    items = await _svc().list_company_admins(search=search)
    return {"success": True, "items": items}


@router.get("/analytics/overview", response_model=dict)
async def platform_analytics(_: dict = Depends(require_super_admin)):
    data = await _svc().platform_analytics()
    return {"success": True, **data}
