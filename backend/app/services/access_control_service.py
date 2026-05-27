"""Centralized attribute-based access control (ABAC-lite) for repository visibility."""

from __future__ import annotations

from typing import Any

from datetime import datetime, timezone

from motor.motor_asyncio import AsyncIOMotorDatabase

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status

from app.core.tenancy import apply_company_scope, user_company_oid, user_department_oid, user_role
from app.models.user_model import EnterpriseRole

ACCESS_SCOPE_DEPARTMENT = "department"
ACCESS_SCOPE_CUSTOM = "custom"
ACCESS_SCOPE_COMPANY = "company"
VALID_ACCESS_SCOPES = frozenset({ACCESS_SCOPE_DEPARTMENT, ACCESS_SCOPE_CUSTOM, ACCESS_SCOPE_COMPANY})


def _to_oid(value: object | None, *, label: str = "id") -> ObjectId | None:
    if value is None:
        return None
    if isinstance(value, ObjectId):
        return value
    raw = str(value).strip()
    if not raw:
        return None
    try:
        return ObjectId(raw)
    except InvalidId:
        return None


def normalize_access_scope(user: dict[str, Any]) -> str:
    scope = (user.get("access_scope") or ACCESS_SCOPE_DEPARTMENT).strip().lower()
    if scope not in VALID_ACCESS_SCOPES:
        return ACCESS_SCOPE_DEPARTMENT
    return scope


def has_company_document_access(user: dict[str, Any]) -> bool:
    role = user_role(user)
    if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
        return True
    if bool(user.get("can_view_all_company_documents")):
        return True
    return normalize_access_scope(user) == ACCESS_SCOPE_COMPANY


def has_cross_department_access(user: dict[str, Any]) -> bool:
    """User may browse more than their home department (company-wide or custom list)."""
    role = user_role(user)
    if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
        return True
    scope = normalize_access_scope(user)
    return scope in (ACCESS_SCOPE_COMPANY, ACCESS_SCOPE_CUSTOM) or bool(user.get("can_view_all_company_documents"))


def can_manage_all_documents(user: dict[str, Any]) -> bool:
    role = user_role(user)
    if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
        return True
    return bool(user.get("can_manage_all_company_documents"))


def allowed_department_oids(user: dict[str, Any]) -> list[ObjectId]:
    """Departments this user may access (home department always included when set)."""
    scope = normalize_access_scope(user)
    home = user_department_oid(user)
    if has_company_document_access(user):
        return []
    if scope == ACCESS_SCOPE_DEPARTMENT:
        return [home] if home is not None else []
    if scope == ACCESS_SCOPE_CUSTOM:
        raw = user.get("allowed_department_ids") or []
        out: list[ObjectId] = []
        seen: set[str] = set()
        for item in raw:
            oid = _to_oid(item, label="department_id")
            if oid is None:
                continue
            key = str(oid)
            if key in seen:
                continue
            seen.add(key)
            out.append(oid)
        if home is not None and str(home) not in seen:
            out.append(home)
        return out
    return [home] if home is not None else []


class AccessControlService:
    """Single source of truth for document / repository visibility filters."""

    @staticmethod
    async def has_document_share_grant(
        db: AsyncIOMotorDatabase,
        *,
        user: dict[str, Any],
        row: dict[str, Any],
        permission_required: str = "view",
    ) -> bool:
        """Check `document_shares` for immutable shared-document visibility."""
        share_collection = db["document_shares"]
        role = user_role(user)

        user_id = user.get("id") or user.get("_id") or ""
        if not user_id:
            return False

        # Enforce company isolation even if a share row exists elsewhere.
        if role not in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            uc = user.get("company_id")
            if uc is None or str(row.get("company_id")) != str(uc):
                return False

        doc_id = str(row.get("_id") or row.get("document_id") or "")
        if not doc_id:
            return False

        now = datetime.now(timezone.utc)
        allowed_depts = [str(oid) for oid in allowed_department_oids(user)]
        share_perms = [permission_required]
        if permission_required == "view":
            share_perms = ["view", "edit"]

        targets: list[dict[str, Any]] = [{"shared_with_user_id": user_id}]
        if allowed_depts:
            targets.append({"shared_with_department_id": {"$in": allowed_depts}})

        return (
            await share_collection.find_one(
                {
                    "document_id": doc_id,
                    "permission": {"$in": share_perms},
                    "$and": [
                        {"$or": [{"expires_at": None}, {"expires_at": {"$gt": now}}]},
                        {"$or": targets},
                    ],
                },
                {"_id": 1},
            )
            is not None
        )

    @staticmethod
    async def shared_view_document_ids(
        db: AsyncIOMotorDatabase,
        *,
        user: dict[str, Any],
    ) -> set[str]:
        """All document IDs visible to the user via `document_shares`."""
        shares = db["document_shares"]
        docs = db["documents"]

        user_id = user.get("id") or user.get("_id") or ""
        if not user_id:
            return set()

        role = user_role(user)
        now = datetime.now(timezone.utc)

        allowed_depts = [str(oid) for oid in allowed_department_oids(user)]
        targets: list[dict[str, Any]] = [{"shared_with_user_id": user_id}]
        if allowed_depts:
            targets.append({"shared_with_department_id": {"$in": allowed_depts}})

        # Gather candidate doc ids from shares.
        raw_doc_ids: list[str] = []
        async for s in shares.find(
            {
                "permission": {"$in": ["view", "edit"]},
                "$and": [
                    {"$or": [{"expires_at": None}, {"expires_at": {"$gt": now}}]},
                    {"$or": targets},
                ],
            },
            {"document_id": 1},
        ):
            did = s.get("document_id")
            if isinstance(did, str) and did.strip():
                raw_doc_ids.append(did.strip())

        doc_oids: list[ObjectId] = []
        for did in raw_doc_ids:
            try:
                doc_oids.append(ObjectId(did))
            except Exception:
                continue
        if not doc_oids:
            return set()

        q_docs: dict[str, Any] = {"_id": {"$in": doc_oids}, "status": "active"}
        if role not in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            uc = user.get("company_id")
            if uc is None:
                return set()
            try:
                q_docs["company_id"] = ObjectId(str(uc))
            except Exception:
                return set()

        out: set[str] = set()
        async for d in docs.find(q_docs, {"_id": 1}):
            out.add(str(d.get("_id")))
        return out

    @staticmethod
    def build_document_filter(user: dict[str, Any], base: dict[str, Any] | None = None) -> dict[str, Any]:
        match: dict[str, Any] = apply_company_scope(user, base)

        role = user_role(user)
        if role == EnterpriseRole.SUPER_ADMIN.value:
            return match
        if role == EnterpriseRole.COMPANY_ADMIN.value:
            return match
        if has_company_document_access(user):
            return match

        scope = normalize_access_scope(user)
        if scope == ACCESS_SCOPE_CUSTOM:
            dept_ids = allowed_department_oids(user)
            if not dept_ids:
                return {"_id": {"$exists": False}}
            match["department_id"] = {"$in": dept_ids}
            return match

        did = user_department_oid(user)
        if did is None:
            return {"_id": {"$exists": False}}
        match["department_id"] = did
        return match

    @staticmethod
    def build_department_analytics_filter(user: dict[str, Any]) -> dict[str, Any]:
        """Department constraint for analytics aggregates (empty dict = no extra dept filter)."""
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return {}
        if has_company_document_access(user):
            return {}
        scope = normalize_access_scope(user)
        if scope == ACCESS_SCOPE_CUSTOM:
            dept_ids = allowed_department_oids(user)
            if not dept_ids:
                return {"department_id": {"$exists": False}}
            return {"department_id": {"$in": dept_ids}}
        did = user_department_oid(user)
        if did is None:
            return {"department_id": {"$exists": False}}
        return {"department_id": did}

    @staticmethod
    def can_access_department(user: dict[str, Any], department_id: ObjectId) -> bool:
        role = user_role(user)
        if role == EnterpriseRole.SUPER_ADMIN.value:
            return True
        cid = user_company_oid(user)
        if role == EnterpriseRole.COMPANY_ADMIN.value:
            return True
        if has_company_document_access(user):
            return True
        allowed = allowed_department_oids(user)
        if not allowed:
            return False
        return department_id in allowed

    @staticmethod
    def can_access_document_row(user: dict[str, Any], row: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            uc = user_company_oid(user)
            if uc is None:
                return True
            return str(row.get("company_id")) == str(uc)
        uc = user_company_oid(user)
        if not uc or str(row.get("company_id")) != str(uc):
            return False
        did = row.get("department_id")
        if did is None:
            return False
        try:
            dept_oid = did if isinstance(did, ObjectId) else ObjectId(str(did))
        except InvalidId:
            return False
        return AccessControlService.can_access_department(user, dept_oid)

    @staticmethod
    def apply_department_query_param(
        user: dict[str, Any],
        match: dict[str, Any],
        department_id: str | None,
    ) -> dict[str, Any]:
        """Optional UI department filter — must stay within user's access scope."""
        if not department_id or not str(department_id).strip():
            return match
        req = _to_oid(department_id, label="department_id")
        if req is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid department_id")
        if not AccessControlService.can_access_department(user, req):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot access documents in this department",
            )
        match["department_id"] = req
        return match

    @staticmethod
    def normalize_user_access_fields(
        *,
        access_scope: str | None,
        allowed_department_ids: list[str] | None,
        can_view_all_company_documents: bool | None,
        can_manage_all_company_documents: bool | None,
    ) -> dict[str, Any]:
        scope = (access_scope or ACCESS_SCOPE_DEPARTMENT).strip().lower()
        if scope not in VALID_ACCESS_SCOPES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid access_scope")

        oids: list[ObjectId] = []
        if scope == ACCESS_SCOPE_CUSTOM:
            for raw in allowed_department_ids or []:
                oid = _to_oid(raw, label="department_id")
                if oid is not None:
                    oids.append(oid)
            if not oids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Select at least one department for custom access scope",
                )

        view_all = bool(can_view_all_company_documents) if can_view_all_company_documents is not None else False
        manage_all = bool(can_manage_all_company_documents) if can_manage_all_company_documents is not None else False
        if scope == ACCESS_SCOPE_COMPANY:
            view_all = True

        return {
            "access_scope": scope,
            "allowed_department_ids": oids if scope == ACCESS_SCOPE_CUSTOM else [],
            "can_view_all_company_documents": view_all,
            "can_manage_all_company_documents": manage_all,
        }
