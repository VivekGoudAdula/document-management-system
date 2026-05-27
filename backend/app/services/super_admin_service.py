"""Platform owner operations: tenants, company admins, global analytics."""

from __future__ import annotations

import re
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.core.security import hash_password
from app.models.company_model import build_company_document, serialize_company
from app.models.user_model import EnterpriseRole, build_user_document, serialize_user
from app.schemas.admin_schema import OrganizationCreateRequest
from app.services.audit_logger import create_audit_log


def _derive_company_code(name: str, domain: str) -> str:
    base = re.sub(r"[^A-Za-z0-9]", "", (domain.split(".")[0] if domain else name))[:8].upper()
    return base or "ORG"


class SuperAdminService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.users = db["users"]
        self.companies = db["companies"]

    async def platform_stats(self) -> dict:
        total_companies = await self.companies.count_documents({"is_active": True})
        total_users = await self.users.count_documents({"is_active": True})
        company_admins = await self.users.count_documents(
            {"role": EnterpriseRole.COMPANY_ADMIN.value, "is_active": True}
        )
        repo_docs = await self.db["documents"].count_documents(
            {"status": "active", "document_type_id": {"$exists": True, "$ne": None}},
        )
        active_wf = 0
        try:
            active_wf = await self.db["workflow_instances"].count_documents(
                {"status": {"$in": ["pending", "in_progress"]}},
            )
        except Exception:
            pass
        return {
            "total_companies": total_companies,
            "total_users": total_users,
            "company_admins": company_admins,
            "active_workflows": active_wf,
            "total_documents": repo_docs,
        }

    async def list_organizations(self, *, search: str | None) -> list[dict]:
        clauses: list[dict] = []
        if search and search.strip():
            rx = re.escape(search.strip())
            clauses.append(
                {
                    "$or": [
                        {"company_name": {"$regex": rx, "$options": "i"}},
                        {"company_code": {"$regex": rx, "$options": "i"}},
                        {"company_domain": {"$regex": rx, "$options": "i"}},
                    ]
                }
            )
        match: dict = {}
        if len(clauses) == 1:
            match = clauses[0]
        elif len(clauses) > 1:
            match = {"$and": clauses}

        rows = [doc async for doc in self.companies.find(match).limit(500)]
        _epoch = datetime.min.replace(tzinfo=timezone.utc)
        rows.sort(key=lambda d: d.get("created_at") or _epoch, reverse=True)

        company_ids = [r["_id"] for r in rows if r.get("_id")]
        counts: dict = {}
        if company_ids:
            async for s in self.users.aggregate(
                [
                    {"$match": {"company_id": {"$in": company_ids}}},
                    {"$group": {"_id": "$company_id", "employee_count": {"$sum": 1}}},
                ]
            ):
                counts[s["_id"]] = int(s.get("employee_count", 0))

        out: list[dict] = []
        for row in rows:
            cid = row.get("_id")
            out.append(serialize_company(row, employee_count=counts.get(cid, 0)))
        return out

    async def create_organization(self, payload: OrganizationCreateRequest, *, actor: dict) -> dict:
        code = (payload.company_code or _derive_company_code(payload.company_name, payload.company_domain)).upper()
        if await self.companies.find_one({"company_code": code}):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Company code already exists")
        domain = payload.company_domain.lower().strip()
        if domain and await self.companies.find_one({"company_domain": domain}):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Company domain already registered")

        email = str(payload.admin_email).lower().strip()
        if await self.users.find_one({"email": email}):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Admin email already exists")

        company_doc = build_company_document(
            company_name=payload.company_name,
            company_code=code,
            company_domain=domain,
        )
        try:
            cins = await self.companies.insert_one(company_doc)
        except DuplicateKeyError:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Company already exists") from None

        cid = cins.inserted_id
        admin_doc = build_user_document(
            full_name=payload.admin_full_name,
            email=email,
            hashed_password=hash_password(payload.admin_password),
            role=EnterpriseRole.COMPANY_ADMIN.value,
            company_id=cid,
            created_by=str(actor["_id"]),
        )
        try:
            uins = await self.users.insert_one(admin_doc)
        except DuplicateKeyError:
            await self.companies.delete_one({"_id": cid})
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Admin email already exists") from None

        company = await self.companies.find_one({"_id": cid})
        admin_user = await self.users.find_one({"_id": uins.inserted_id})
        await create_audit_log(
            self.db,
            event_type="organization_created",
            entity_type="company",
            entity_id=str(cid),
            transaction_id=None,
            user=serialize_user(actor),
            metadata={"company_code": code, "admin_email": email},
        )
        return {
            "company": serialize_company(company, employee_count=1),
            "company_admin": serialize_user(admin_user),
        }

    async def list_company_admins(self, *, search: str | None) -> list[dict]:
        match: dict = {"role": EnterpriseRole.COMPANY_ADMIN.value}
        if search and search.strip():
            rx = re.escape(search.strip())
            match["$or"] = [
                {"email": {"$regex": rx, "$options": "i"}},
                {"full_name": {"$regex": rx, "$options": "i"}},
            ]
        items: list[dict] = []
        async for u in self.users.find(match).sort("_id", -1).limit(500):
            row = serialize_user(u)
            cid = u.get("company_id")
            if cid:
                co = await self.companies.find_one({"_id": cid})
                row["company_name"] = (co or {}).get("company_name") or ""
            items.append(row)
        return items

    async def platform_analytics(self) -> dict:
        from app.services.admin_service import AdminService

        data = await AdminService(self.db).analytics_overview(actor_role=EnterpriseRole.SUPER_ADMIN.value)
        data["total_companies"] = await self.companies.count_documents({"is_active": True})
        return data
