from datetime import datetime, timezone
from enum import Enum
from typing import Any

from bson import ObjectId


class EnterpriseRole(str, Enum):
    SUPER_ADMIN = "super_admin"
    COMPANY_ADMIN = "company_admin"
    DEPARTMENT_POC = "department_poc"
    EMPLOYEE = "employee"


VALID_ROLES = {r.value for r in EnterpriseRole}

COMPANY_SCOPED_ROLES = frozenset(
    {
        EnterpriseRole.COMPANY_ADMIN.value,
        EnterpriseRole.DEPARTMENT_POC.value,
        EnterpriseRole.EMPLOYEE.value,
    }
)

DEPARTMENT_SCOPED_ROLES = frozenset(
    {
        EnterpriseRole.DEPARTMENT_POC.value,
        EnterpriseRole.EMPLOYEE.value,
    }
)


def normalize_role(role: str | None) -> str:
    """Map stored role to canonical enterprise role."""
    if not role:
        return EnterpriseRole.EMPLOYEE.value
    r = (role or "").strip().lower()
    if r in VALID_ROLES:
        return r
    legacy_map = {
        "admin": EnterpriseRole.SUPER_ADMIN.value,
        "superadmin": EnterpriseRole.SUPER_ADMIN.value,
        "org_admin": EnterpriseRole.COMPANY_ADMIN.value,
        "poc": EnterpriseRole.DEPARTMENT_POC.value,
        "dept_poc": EnterpriseRole.DEPARTMENT_POC.value,
        "department_head": EnterpriseRole.DEPARTMENT_POC.value,
    }
    return legacy_map.get(r, EnterpriseRole.EMPLOYEE.value)


def is_platform_owner(user: dict[str, Any]) -> bool:
    return normalize_role(user.get("role")) == EnterpriseRole.SUPER_ADMIN.value


def build_user_document(
    *,
    full_name: str,
    email: str,
    hashed_password: str,
    role: str,
    company_id: ObjectId | None = None,
    department_id: ObjectId | None = None,
    department: str = "",
    designation: str = "",
    created_by: str | None = None,
    access_scope: str = "department",
    allowed_department_ids: list[ObjectId] | None = None,
    can_view_all_company_documents: bool = False,
    can_manage_all_company_documents: bool = False,
) -> dict:
    now = datetime.now(timezone.utc)
    nr = normalize_role(role)
    doc: dict[str, Any] = {
        "full_name": full_name.strip(),
        "email": email.lower().strip(),
        "hashed_password": hashed_password,
        "role": nr,
        "department": (department or "").strip(),
        "designation": (designation or "").strip(),
        "is_active": True,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
        "last_login_at": None,
    }
    if nr == EnterpriseRole.SUPER_ADMIN.value:
        pass
    elif company_id is not None:
        doc["company_id"] = company_id
    if department_id is not None:
        doc["department_id"] = department_id
    doc["access_scope"] = (access_scope or "department").strip().lower()
    doc["allowed_department_ids"] = list(allowed_department_ids or [])
    doc["can_view_all_company_documents"] = bool(can_view_all_company_documents)
    doc["can_manage_all_company_documents"] = bool(can_manage_all_company_documents)
    return doc


def serialize_user(user: dict) -> dict:
    """JSON-safe user; tolerates partial / legacy documents in admin listings."""
    cid = user.get("company_id")
    did = user.get("department_id")
    role = normalize_role(user.get("role"))
    oid = user.get("_id")
    return {
        "id": str(oid) if oid is not None else "",
        "full_name": (user.get("full_name") or "").strip() or "—",
        "email": (user.get("email") or "").strip() or "—",
        "role": role,
        "company_id": str(cid) if cid is not None else None,
        "department_id": str(did) if did is not None else None,
        "department": user.get("department") or "",
        "designation": user.get("designation") or "",
        "is_active": user.get("is_active", True),
        "created_at": user.get("created_at"),
        "updated_at": user.get("updated_at"),
        "last_login_at": user.get("last_login_at"),
        "permissions": user.get("permissions") or [],
        "access_scope": (user.get("access_scope") or "department").strip().lower(),
        "allowed_department_ids": [str(x) for x in (user.get("allowed_department_ids") or [])],
        "can_view_all_company_documents": bool(user.get("can_view_all_company_documents")),
        "can_manage_all_company_documents": bool(user.get("can_manage_all_company_documents")),
    }
