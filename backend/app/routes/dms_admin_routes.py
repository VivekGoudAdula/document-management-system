"""Admin configuration APIs for domain-agnostic DMS."""

from fastapi import APIRouter, Depends, Query, status

from app.core.database import get_database
from app.core.dependencies import require_company_admin_or_super
from app.models.user_model import serialize_user
from app.schemas.dms_schema import (
    AccessRuleCreateRequest,
    AccessRuleUpdateRequest,
    CategoryCreateRequest,
    CategoryUpdateRequest,
    DepartmentCreateRequest,
    DepartmentUpdateRequest,
    DocumentTypeCreateRequest,
    DocumentTypeUpdateRequest,
)
from app.services.dms_config_service import DmsConfigService

router = APIRouter(prefix="/api/admin/dms", tags=["DMS Admin"])


def _svc() -> DmsConfigService:
    return DmsConfigService(get_database())


# --- Departments ---
@router.get("/departments")
async def list_departments(
    company_id: str | None = Query(None),
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    items = await _svc().list_departments(company_id=company_id, user=user)
    return {"success": True, "items": items}


@router.post("/departments", status_code=status.HTTP_201_CREATED)
async def create_department(payload: DepartmentCreateRequest, current_user: dict = Depends(require_company_admin_or_super)):
    user = serialize_user(current_user)
    row = await _svc().create_department(payload.model_dump(), user=user)
    return {"success": True, "department": row}


@router.put("/departments/{department_id}")
async def update_department(
    department_id: str,
    payload: DepartmentUpdateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    row = await _svc().update_department(department_id, payload.model_dump(exclude_unset=True), user=user)
    return {"success": True, "department": row}


# --- Categories ---
@router.get("/categories")
async def list_categories(
    company_id: str | None = Query(None),
    department_id: str | None = Query(None),
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    items = await _svc().list_categories(company_id=company_id, department_id=department_id, user=user)
    return {"success": True, "items": items}


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(payload: CategoryCreateRequest, current_user: dict = Depends(require_company_admin_or_super)):
    user = serialize_user(current_user)
    row = await _svc().create_category(payload.model_dump(), user=user)
    return {"success": True, "category": row}


@router.put("/categories/{category_id}")
async def update_category(
    category_id: str,
    payload: CategoryUpdateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    row = await _svc().update_category(category_id, payload.model_dump(exclude_unset=True), user=user)
    return {"success": True, "category": row}


# --- Document types ---
@router.get("/document-types")
async def list_document_types(
    company_id: str | None = Query(None),
    department_id: str | None = Query(None),
    category_id: str | None = Query(None),
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    items = await _svc().list_document_types(
        company_id=company_id,
        department_id=department_id,
        category_id=category_id,
        user=user,
    )
    return {"success": True, "items": items}


@router.post("/document-types", status_code=status.HTTP_201_CREATED)
async def create_document_type(payload: DocumentTypeCreateRequest, current_user: dict = Depends(require_company_admin_or_super)):
    user = serialize_user(current_user)
    row = await _svc().create_document_type(payload.model_dump(), user=user)
    return {"success": True, "document_type": row}


@router.put("/document-types/{type_id}")
async def update_document_type(
    type_id: str,
    payload: DocumentTypeUpdateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    row = await _svc().update_document_type(type_id, payload.model_dump(exclude_unset=True), user=user)
    return {"success": True, "document_type": row}


# --- Access rules ---
@router.get("/access-rules")
async def list_access_rules(
    company_id: str | None = Query(None),
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    items = await _svc().list_access_rules(company_id=company_id, user=user)
    return {"success": True, "items": items}


@router.post("/access-rules", status_code=status.HTTP_201_CREATED)
async def create_access_rule(payload: AccessRuleCreateRequest, current_user: dict = Depends(require_company_admin_or_super)):
    user = serialize_user(current_user)
    row = await _svc().create_access_rule(payload.model_dump(), user=user)
    return {"success": True, "access_rule": row}


@router.put("/access-rules/{rule_id}")
async def update_access_rule(
    rule_id: str,
    payload: AccessRuleUpdateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    row = await _svc().update_access_rule(rule_id, payload.model_dump(exclude_unset=True), user=user)
    return {"success": True, "access_rule": row}


@router.delete("/access-rules/{rule_id}")
async def delete_access_rule(rule_id: str, current_user: dict = Depends(require_company_admin_or_super)):
    user = serialize_user(current_user)
    await _svc().delete_access_rule(rule_id, user=user)
    return {"success": True, "message": "Rule removed"}
