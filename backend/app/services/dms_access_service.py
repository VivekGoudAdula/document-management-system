"""Dynamic access rules for repository documents (role + optional department scope)."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase


class DmsAccessService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.rules = db["access_rules"]
        self.departments = db["departments"]

    async def _department_name(self, department_id: ObjectId) -> str:
        d = await self.departments.find_one({"_id": department_id})
        return (d or {}).get("name") or ""

    async def can(
        self,
        *,
        user: dict[str, Any],
        company_id: ObjectId,
        department_id: ObjectId,
        permission: str,
    ) -> bool:
        from app.models.user_model import EnterpriseRole, normalize_role

        role = normalize_role(user.get("role"))
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return True
        from app.services.access_control_service import AccessControlService

        if role in (EnterpriseRole.DEPARTMENT_POC.value, EnterpriseRole.EMPLOYEE.value):
            if not AccessControlService.can_access_department(user, department_id):
                return False

        uid_company = user.get("company_id")
        if uid_company is None:
            return False
        try:
            if ObjectId(str(uid_company)) != company_id:
                return False
        except Exception:
            return False

        user_dept_name = (user.get("department") or "").strip().lower()
        doc_dept_name = (await self._department_name(department_id)).strip().lower()

        rules: list[dict[str, Any]] = []
        async for r in self.rules.find({"company_id": company_id, "role": role}):
            rules.append(r)

        if not rules:
            if permission == "view":
                return True
            if permission == "upload":
                if not user_dept_name:
                    return True
                return bool(doc_dept_name) and user_dept_name == doc_dept_name
            return False

        for r in rules:
            rid = r.get("department_id")
            if rid is not None and rid != department_id:
                continue
            perms = r.get("permissions") or {}
            if perms.get(permission):
                return True

        if permission == "view":
            return AccessControlService.can_access_department(user, department_id)
        return False
