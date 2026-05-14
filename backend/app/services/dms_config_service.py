"""Admin CRUD for departments, categories, document types, and access rules."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.enterprise_document_model import (
    build_access_rule_doc,
    build_department_doc,
    build_document_category_doc,
    build_document_type_doc,
    normalize_metadata_schema,
    serialize_access_rule,
    serialize_department,
    serialize_document_category,
    serialize_document_type,
)
def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value.strip())
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {label}") from exc


def _sort_by_name(docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """In-memory sort — Azure Cosmos DB for MongoDB rejects order-by on paths not in the query index."""
    return sorted(docs, key=lambda d: str(d.get("name") or "").casefold())


def _sort_by_role(docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(docs, key=lambda d: str(d.get("role") or "").casefold())


class DmsConfigService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.departments = db["departments"]
        self.categories = db["document_categories"]
        self.types = db["document_types"]
        self.rules = db["access_rules"]
        self.companies = db["companies"]

    def _require_admin(self, user: dict) -> None:
        if user.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")

    async def _company_exists(self, cid: ObjectId) -> None:
        if await self.companies.find_one({"_id": cid}) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")

    # --- Departments ---
    async def list_departments(self, *, company_id: str | None, user: dict) -> list[dict[str, Any]]:
        self._require_admin(user)
        q: dict[str, Any] = {}
        if company_id and company_id.strip():
            q["company_id"] = _oid(company_id, label="company_id")
        docs = [d async for d in self.departments.find(q).limit(500)]
        return [serialize_department(d) for d in _sort_by_name(docs)]

    async def create_department(self, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        cid = _oid(payload["company_id"], label="company_id")
        await self._company_exists(cid)
        doc = build_department_doc(
            company_id=cid,
            name=payload["name"],
            description=payload.get("description") or "",
            created_by=user["id"],
        )
        ins = await self.departments.insert_one(doc)
        row = await self.departments.find_one({"_id": ins.inserted_id})
        return serialize_department(row)

    async def update_department(self, department_id: str, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        oid = _oid(department_id, label="department_id")
        row = await self.departments.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found")
        from datetime import datetime, timezone

        updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
        if payload.get("name") is not None:
            updates["name"] = str(payload["name"]).strip()
        if payload.get("description") is not None:
            updates["description"] = str(payload["description"]).strip()
        if payload.get("is_active") is not None:
            updates["is_active"] = bool(payload["is_active"])
        if len(updates) > 1:
            await self.departments.update_one({"_id": oid}, {"$set": updates})
        fresh = await self.departments.find_one({"_id": oid})
        return serialize_department(fresh)

    # --- Categories ---
    async def list_categories(self, *, company_id: str | None, department_id: str | None, user: dict) -> list[dict[str, Any]]:
        self._require_admin(user)
        q: dict[str, Any] = {}
        if company_id and str(company_id).strip():
            q["company_id"] = _oid(str(company_id), label="company_id")
        if department_id and str(department_id).strip():
            q["department_id"] = _oid(str(department_id), label="department_id")
        docs = [d async for d in self.categories.find(q).limit(500)]
        return [serialize_document_category(d) for d in _sort_by_name(docs)]

    async def create_category(self, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        cid = _oid(payload["company_id"], label="company_id")
        did = _oid(payload["department_id"], label="department_id")
        await self._company_exists(cid)
        if await self.departments.find_one({"_id": did, "company_id": cid}) is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department not in company")
        wf: ObjectId | None = None
        if payload.get("workflow_template_id"):
            wf = _oid(str(payload["workflow_template_id"]), label="workflow_template_id")
        doc = build_document_category_doc(
            company_id=cid,
            department_id=did,
            name=payload["name"],
            description=payload.get("description") or "",
            workflow_template_id=wf,
        )
        ins = await self.categories.insert_one(doc)
        row = await self.categories.find_one({"_id": ins.inserted_id})
        return serialize_document_category(row)

    async def update_category(self, category_id: str, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        oid = _oid(category_id, label="category_id")
        row = await self.categories.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
        from datetime import datetime, timezone

        updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
        if payload.get("name") is not None:
            updates["name"] = str(payload["name"]).strip()
        if payload.get("description") is not None:
            updates["description"] = str(payload["description"]).strip()
        if payload.get("is_active") is not None:
            updates["is_active"] = bool(payload["is_active"])
        if "workflow_template_id" in payload:
            raw = payload.get("workflow_template_id")
            if raw:
                updates["workflow_template_id"] = _oid(str(raw), label="workflow_template_id")
            else:
                updates["workflow_template_id"] = None
        await self.categories.update_one({"_id": oid}, {"$set": updates})
        fresh = await self.categories.find_one({"_id": oid})
        return serialize_document_category(fresh)

    # --- Document types ---
    async def list_document_types(
        self,
        *,
        company_id: str | None,
        department_id: str | None,
        category_id: str | None,
        user: dict,
    ) -> list[dict[str, Any]]:
        self._require_admin(user)
        q: dict[str, Any] = {}
        if company_id and str(company_id).strip():
            q["company_id"] = _oid(str(company_id), label="company_id")
        if department_id and str(department_id).strip():
            q["department_id"] = _oid(str(department_id), label="department_id")
        if category_id and str(category_id).strip():
            q["category_id"] = _oid(str(category_id), label="category_id")
        docs = [d async for d in self.types.find(q).limit(500)]
        return [serialize_document_type(d) for d in _sort_by_name(docs)]

    async def create_document_type(self, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        cid = _oid(payload["company_id"], label="company_id")
        did = _oid(payload["department_id"], label="department_id")
        cat = _oid(payload["category_id"], label="category_id")
        await self._company_exists(cid)
        if await self.categories.find_one({"_id": cat, "company_id": cid, "department_id": did}) is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Category not in department/company")
        wf: ObjectId | None = None
        if payload.get("workflow_template_id"):
            wf = _oid(str(payload["workflow_template_id"]), label="workflow_template_id")
        rp: ObjectId | None = None
        if payload.get("retention_policy_id"):
            rp = _oid(str(payload["retention_policy_id"]), label="retention_policy_id")
        schema_in = payload.get("metadata_schema") or []
        if hasattr(schema_in, "model_dump"):
            schema_in = [x.model_dump() if hasattr(x, "model_dump") else x for x in schema_in]
        doc = build_document_type_doc(
            company_id=cid,
            department_id=did,
            category_id=cat,
            name=payload["name"],
            code=payload["code"],
            description=payload.get("description") or "",
            allowed_extensions=payload.get("allowed_extensions") or [],
            workflow_template_id=wf,
            retention_policy_id=rp,
            metadata_schema=normalize_metadata_schema(list(schema_in)),
        )
        ins = await self.types.insert_one(doc)
        row = await self.types.find_one({"_id": ins.inserted_id})
        return serialize_document_type(row)

    async def update_document_type(self, type_id: str, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        oid = _oid(type_id, label="document_type_id")
        row = await self.types.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document type not found")
        from datetime import datetime, timezone

        updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
        if payload.get("name") is not None:
            updates["name"] = str(payload["name"]).strip()
        if payload.get("code") is not None:
            updates["code"] = str(payload["code"]).strip().upper()[:32]
        if payload.get("description") is not None:
            updates["description"] = str(payload["description"]).strip()
        if payload.get("allowed_extensions") is not None:
            exts = [e.lower().strip().lstrip(".") for e in payload["allowed_extensions"] if str(e).strip()]
            updates["allowed_extensions"] = exts
        if "workflow_template_id" in payload:
            raw = payload.get("workflow_template_id")
            updates["workflow_template_id"] = _oid(str(raw), label="workflow_template_id") if raw else None
        if "retention_policy_id" in payload:
            raw = payload.get("retention_policy_id")
            updates["retention_policy_id"] = _oid(str(raw), label="retention_policy_id") if raw else None
        if payload.get("metadata_schema") is not None:
            ms = payload["metadata_schema"]
            if ms and hasattr(ms[0], "model_dump"):
                ms = [x.model_dump() for x in ms]
            updates["metadata_schema"] = normalize_metadata_schema(list(ms))
        if payload.get("is_active") is not None:
            updates["is_active"] = bool(payload["is_active"])
        await self.types.update_one({"_id": oid}, {"$set": updates})
        fresh = await self.types.find_one({"_id": oid})
        return serialize_document_type(fresh)

    async def get_document_type_public(self, type_id: str, user: dict) -> dict[str, Any]:
        """Employees need schema for upload forms."""
        oid = _oid(type_id, label="document_type_id")
        row = await self.types.find_one({"_id": oid, "is_active": True})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document type not found")
        cid = row.get("company_id")
        if user.get("role") != "admin":
            uc = user.get("company_id")
            if not uc or str(uc) != str(cid):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
        return serialize_document_type(row)

    # --- Access rules ---
    async def list_access_rules(self, *, company_id: str | None, user: dict) -> list[dict[str, Any]]:
        self._require_admin(user)
        q: dict[str, Any] = {}
        if company_id and str(company_id).strip():
            q["company_id"] = _oid(str(company_id), label="company_id")
        docs = [d async for d in self.rules.find(q).limit(200)]
        return [serialize_access_rule(d) for d in _sort_by_role(docs)]

    async def create_access_rule(self, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        cid = _oid(payload["company_id"], label="company_id")
        await self._company_exists(cid)
        did: ObjectId | None = None
        if payload.get("department_id"):
            did = _oid(str(payload["department_id"]), label="department_id")
            if await self.departments.find_one({"_id": did, "company_id": cid}) is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department not in company")
        doc = build_access_rule_doc(
            company_id=cid,
            department_id=did,
            role=str(payload.get("role") or "employee"),
            permissions=payload.get("permissions") or {},
            created_by=user["id"],
        )
        ins = await self.rules.insert_one(doc)
        row = await self.rules.find_one({"_id": ins.inserted_id})
        return serialize_access_rule(row)

    async def update_access_rule(self, rule_id: str, payload: dict, user: dict) -> dict[str, Any]:
        self._require_admin(user)
        oid = _oid(rule_id, label="access_rule_id")
        row = await self.rules.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
        from datetime import datetime, timezone

        updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
        if "department_id" in payload:
            raw = payload.get("department_id")
            if raw:
                did = _oid(str(raw), label="department_id")
                cid = row["company_id"]
                if await self.departments.find_one({"_id": did, "company_id": cid}) is None:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department not in company")
                updates["department_id"] = did
            else:
                updates["department_id"] = None
        if payload.get("permissions") is not None:
            updates["permissions"] = {**((row.get("permissions") or {})), **dict(payload["permissions"])}
        await self.rules.update_one({"_id": oid}, {"$set": updates})
        fresh = await self.rules.find_one({"_id": oid})
        return serialize_access_rule(fresh)

    async def delete_access_rule(self, rule_id: str, user: dict) -> None:
        self._require_admin(user)
        oid = _oid(rule_id, label="access_rule_id")
        await self.rules.delete_one({"_id": oid})
