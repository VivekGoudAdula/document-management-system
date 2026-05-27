"""Enterprise multi-tenant scope filters — enforced on every repository/query path."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status

from app.models.user_model import EnterpriseRole, is_platform_owner, normalize_role


def user_role(user: dict[str, Any]) -> str:
    return normalize_role(user.get("role"))


def user_company_oid(user: dict[str, Any]) -> ObjectId | None:
    cid = user.get("company_id")
    if cid is None:
        return None
    if isinstance(cid, ObjectId):
        return cid
    try:
        return ObjectId(str(cid))
    except InvalidId:
        return None


def user_department_oid(user: dict[str, Any]) -> ObjectId | None:
    did = user.get("department_id")
    if did is None:
        return None
    if isinstance(did, ObjectId):
        return did
    try:
        return ObjectId(str(did))
    except InvalidId:
        return None


def apply_company_scope(user: dict[str, Any], filt: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge company isolation into MongoDB filter. Super admin: no company filter."""
    base: dict[str, Any] = dict(filt or {})
    role = user_role(user)
    if role == EnterpriseRole.SUPER_ADMIN.value:
        return base
    cid = user_company_oid(user)
    if cid is None:
        return {"_id": {"$exists": False}}
    base["company_id"] = cid
    return base


def apply_department_scope(user: dict[str, Any], filt: dict[str, Any] | None = None) -> dict[str, Any]:
    """Repository visibility: company scope + ABAC access_scope (department / custom / company)."""
    from app.services.access_control_service import AccessControlService

    return AccessControlService.build_document_filter(user, filt)


def apply_user_list_scope(user: dict[str, Any], filt: dict[str, Any] | None = None) -> dict[str, Any]:
    """Scope user queries by role hierarchy."""
    base: dict[str, Any] = dict(filt or {})
    role = user_role(user)
    if role == EnterpriseRole.SUPER_ADMIN.value:
        return base
    cid = user_company_oid(user)
    if cid is None:
        return {"_id": {"$exists": False}}
    base["company_id"] = cid
    if role == EnterpriseRole.DEPARTMENT_POC.value:
        did = user_department_oid(user)
        if did is None:
            return {"_id": {"$exists": False}}
        base["department_id"] = did
        base["role"] = EnterpriseRole.EMPLOYEE.value
    elif role == EnterpriseRole.COMPANY_ADMIN.value:
        base["role"] = {"$nin": [EnterpriseRole.SUPER_ADMIN.value]}
    return base


def assert_company_access(user: dict[str, Any], company_id: ObjectId) -> None:
    role = user_role(user)
    if role == EnterpriseRole.SUPER_ADMIN.value:
        return
    cid = user_company_oid(user)
    if cid is None or cid != company_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant access denied")


def assert_department_access(user: dict[str, Any], department_id: ObjectId) -> None:
    from app.services.access_control_service import AccessControlService

    if not AccessControlService.can_access_department(user, department_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-department access denied")


def can_manage_company(user: dict[str, Any]) -> bool:
    return user_role(user) in (
        EnterpriseRole.SUPER_ADMIN.value,
        EnterpriseRole.COMPANY_ADMIN.value,
    )


def can_manage_department_config(user: dict[str, Any]) -> bool:
    return user_role(user) in (
        EnterpriseRole.SUPER_ADMIN.value,
        EnterpriseRole.COMPANY_ADMIN.value,
    )


def is_department_scoped(user: dict[str, Any]) -> bool:
    return user_role(user) in (
        EnterpriseRole.DEPARTMENT_POC.value,
        EnterpriseRole.EMPLOYEE.value,
    )


def platform_operator_only(user: dict[str, Any]) -> bool:
    return is_platform_owner(user)
