"""Resolve and persist missing department_id links for scoped users."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.user_model import DEPARTMENT_SCOPED_ROLES, normalize_role


async def ensure_user_department_linked(db: AsyncIOMotorDatabase, user: dict[str, Any]) -> dict[str, Any]:
    """
    If a department-scoped user has a department name but no department_id,
    resolve it within their company and persist (fixes legacy / mis-created accounts).
    """
    if user.get("department_id"):
        return user

    role = normalize_role(user.get("role"))
    if role not in DEPARTMENT_SCOPED_ROLES:
        return user

    dname = (user.get("department") or "").strip()
    if not dname:
        return user

    cid = user.get("company_id")
    dept: dict[str, Any] | None = None
    if cid is not None:
        company_oid = cid if isinstance(cid, ObjectId) else ObjectId(str(cid))
        dept = await db["departments"].find_one(
            {
                "company_id": company_oid,
                "name": {"$regex": f"^{re.escape(dname)}$", "$options": "i"},
            }
        )
    if dept is None:
        dept = await db["departments"].find_one(
            {"name": {"$regex": f"^{re.escape(dname)}$", "$options": "i"}},
        )
    if dept is None:
        return user

    company_oid = dept.get("company_id")

    now = datetime.now(timezone.utc)
    canonical_name = (dept.get("name") or dname).strip()
    updates: dict[str, Any] = {
        "department_id": dept["_id"],
        "department": canonical_name,
        "updated_at": now,
    }
    if company_oid is not None and user.get("company_id") is None:
        updates["company_id"] = company_oid

    await db["users"].update_one({"_id": user["_id"]}, {"$set": updates})
    patched = dict(user)
    patched["department_id"] = dept["_id"]
    patched["department"] = canonical_name
    patched["updated_at"] = now
    if company_oid is not None:
        patched["company_id"] = company_oid
    return patched
