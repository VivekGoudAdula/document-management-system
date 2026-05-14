from datetime import datetime, timezone
from enum import Enum
from typing import Any

from bson import ObjectId


class EnterpriseRole(str, Enum):
    ADMIN = "admin"
    EMPLOYEE = "employee"


VALID_ROLES = {r.value for r in EnterpriseRole}


def normalize_role(role: str | None) -> str:
    """Normalize DB role to admin | employee. Maps legacy enterprise roles."""
    if not role:
        return EnterpriseRole.EMPLOYEE.value
    r = (role or "").strip().lower()
    if r in VALID_ROLES:
        return r
    # Legacy Ultrion DMS roles → two-role model
    legacy_admin = {"super_admin", "company_admin", "admin"}
    if r in legacy_admin:
        return EnterpriseRole.ADMIN.value
    return EnterpriseRole.EMPLOYEE.value


def build_user_document(
    *,
    full_name: str,
    email: str,
    hashed_password: str,
    role: str,
    company_id: ObjectId | None,
    department: str = "",
    designation: str = "",
    created_by: str | None = None,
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
    if company_id is not None:
        doc["company_id"] = company_id
    return doc


def serialize_user(user: dict) -> dict:
    """JSON-safe user; tolerates partial / legacy documents in admin listings."""
    cid = user.get("company_id")
    role = normalize_role(user.get("role"))
    oid = user.get("_id")
    return {
        "id": str(oid) if oid is not None else "",
        "full_name": (user.get("full_name") or "").strip() or "—",
        "email": (user.get("email") or "").strip() or "—",
        "role": role,
        "company_id": str(cid) if cid is not None else None,
        "department": user.get("department") or "",
        "designation": user.get("designation") or "",
        "is_active": user.get("is_active", True),
        "created_at": user.get("created_at"),
        "updated_at": user.get("updated_at"),
        "last_login_at": user.get("last_login_at"),
        "permissions": user.get("permissions") or [],
    }
