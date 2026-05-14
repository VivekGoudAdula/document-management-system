import re
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError, OperationFailure

from app.core.permissions import permissions_for_role
from app.core.security import hash_password
from app.models.company_model import build_company_document, serialize_company
from app.models.user_model import VALID_ROLES, build_user_document, normalize_role, serialize_user
from app.schemas.admin_schema import (
    CompanyCreateRequest,
    CompanyUpdateRequest,
    UserCreateRequest,
    UserUpdateRequest,
)
from app.services.audit_logger import create_audit_log


def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value)
    except InvalidId as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {label}",
        ) from exc


class AdminService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.users = db["users"]
        self.companies = db["companies"]

    async def stats(self) -> dict:
        total_companies = await self.companies.count_documents({"is_active": True})
        total_employees = await self.users.count_documents({"is_active": True, "role": "employee"})
        repo_docs = await self.db["documents"].count_documents(
            {"status": "active", "document_type_id": {"$exists": True, "$ne": None}},
        )
        legacy_tx_docs = 0
        try:
            legacy_tx_docs = await self.db["transaction_documents"].count_documents({"status": "active"})
        except Exception:
            legacy_tx_docs = 0
        total_documents = repo_docs + legacy_tx_docs
        total_procurement = await self.db["procurement_transactions"].count_documents({})
        active_wf = 0
        try:
            from app.services.workflow_service import WorkflowService

            s = await WorkflowService(self.db).admin_monitor_summary()
            active_wf = int(s.get("active_workflow_instances", 0))
        except Exception:
            active_wf = 0
        return {
            "total_companies": total_companies,
            "total_employees": total_employees,
            "active_workflows": active_wf,
            "total_documents": total_documents,
            "total_repository_documents": repo_docs,
            "total_procurement_transactions": total_procurement,
        }

    async def analytics_overview(self) -> dict:
        proc = self.db["procurement_transactions"]
        pdocs = self.db["procurement_documents"]
        total_employees = await self.users.count_documents({"is_active": True, "role": "employee"})
        dms_docs = self.db["documents"]
        total_repository_documents = await dms_docs.count_documents(
            {"status": "active", "document_type_id": {"$exists": True, "$ne": None}},
        )
        total_documents = total_repository_documents
        proc_tx = await proc.count_documents({})
        proc_docs = await pdocs.count_documents({"status": "active"})
        ai_processed = await pdocs.count_documents({"status": "active", "ai_processed": True})
        status_dist: dict[str, int] = {}
        async for row in proc.aggregate([{"$group": {"_id": "$status", "count": {"$sum": 1}}}]):
            sid = row.get("_id") or "unknown"
            status_dist[str(sid)] = int(row.get("count", 0))

        uploads_by_day: list[dict] = []
        try:
            up_pipe = [
                {"$match": {"status": "active", "uploaded_at": {"$exists": True, "$ne": None}}},
                {
                    "$group": {
                        "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$uploaded_at", "timezone": "UTC"}},
                        "count": {"$sum": 1},
                    }
                },
                {"$sort": {"_id": -1}},
                {"$limit": 14},
            ]
            rows_up = [r async for r in pdocs.aggregate(up_pipe)]
            rows_up.sort(key=lambda r: r.get("_id") or "")
            uploads_by_day = [{"date": str(r.get("_id")), "count": int(r.get("count", 0))} for r in rows_up]
        except OperationFailure:
            uploads_by_day = []

        enterprise_uploads_by_day: list[dict] = []
        try:
            e_pipe = [
                {"$match": {"status": "active", "uploaded_at": {"$exists": True, "$ne": None}, "document_type_id": {"$exists": True, "$ne": None}}},
                {
                    "$group": {
                        "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$uploaded_at", "timezone": "UTC"}},
                        "count": {"$sum": 1},
                    }
                },
                {"$sort": {"_id": -1}},
                {"$limit": 14},
            ]
            rows_e = [r async for r in dms_docs.aggregate(e_pipe)]
            rows_e.sort(key=lambda r: r.get("_id") or "")
            enterprise_uploads_by_day = [{"date": str(r.get("_id")), "count": int(r.get("count", 0))} for r in rows_e]
        except OperationFailure:
            enterprise_uploads_by_day = []

        documents_by_department: list[dict] = []
        try:
            async for row in dms_docs.aggregate(
                [
                    {"$match": {"status": "active", "document_type_id": {"$exists": True, "$ne": None}}},
                    {"$group": {"_id": "$department_id", "count": {"$sum": 1}}},
                ]
            ):
                did = row.get("_id")
                label = "—"
                if did is not None:
                    drow = await self.db["departments"].find_one({"_id": did})
                    label = (drow or {}).get("name") or "—"
                documents_by_department.append({"department": label, "count": int(row.get("count", 0))})
        except OperationFailure:
            documents_by_department = []

        document_workflow_status_distribution: dict[str, int] = {}
        try:
            async for row in dms_docs.aggregate(
                [
                    {"$match": {"status": "active", "document_type_id": {"$exists": True, "$ne": None}}},
                    {"$group": {"_id": "$workflow_status", "count": {"$sum": 1}}},
                ]
            ):
                document_workflow_status_distribution[str(row.get("_id") or "unknown")] = int(row.get("count", 0))
        except OperationFailure:
            document_workflow_status_distribution = {}

        workflow_activity: list[dict] = []
        audit = self.db["procurement_audit_log"]
        try:
            async for row in audit.aggregate(
                [{"$group": {"_id": "$action", "count": {"$sum": 1}}}, {"$sort": {"count": -1}}, {"$limit": 12}]
            ):
                workflow_activity.append({"action": str(row.get("_id") or "unknown"), "count": int(row.get("count", 0))})
        except OperationFailure:
            workflow_activity = []

        wf_metrics: dict = {}
        try:
            from app.services.workflow_service import WorkflowService

            wf_metrics = await WorkflowService(self.db).workflow_analytics_metrics()
        except Exception:
            wf_metrics = {}

        active_instances = 0
        try:
            active_instances = await self.db["workflow_instances"].count_documents(
                {"status": {"$in": ["pending", "in_progress"]}},
            )
        except OperationFailure:
            active_instances = 0

        since_30 = datetime.now(timezone.utc) - timedelta(days=30)
        audit_activity_count = 0
        try:
            audit_activity_count = await self.db["audit_logs"].count_documents({"timestamp": {"$gte": since_30}})
        except OperationFailure:
            audit_activity_count = 0
        archive_count = 0
        legal_hold_count = 0
        try:
            archive_count = await self.db["archived_documents"].count_documents({})
            legal_hold_count = await pdocs.count_documents({"legal_hold": True, "status": "active"})
            legal_hold_count += await dms_docs.count_documents({"legal_hold": True, "status": "active"})
        except OperationFailure:
            pass
        active_retention = 0
        total_retention = 0
        try:
            active_retention = await self.db["retention_policies"].count_documents({"is_active": True})
            total_retention = await self.db["retention_policies"].count_documents({})
        except OperationFailure:
            pass
        retention_compliance_rate = round(100.0 * (active_retention / total_retention), 1) if total_retention else 100.0

        return {
            "total_employees": total_employees,
            "total_documents": total_documents,
            "total_repository_documents": total_repository_documents,
            "procurement_transactions": proc_tx,
            "procurement_documents": proc_docs,
            "ai_processed_documents": ai_processed,
            "procurement_status_distribution": status_dist,
            "uploads_by_day": uploads_by_day,
            "enterprise_uploads_by_day": enterprise_uploads_by_day,
            "documents_by_department": documents_by_department,
            "document_workflow_status_distribution": document_workflow_status_distribution,
            "workflow_activity": workflow_activity,
            "active_workflows": active_instances,
            "approvals_today": int(wf_metrics.get("approvals_today", 0)),
            "rejection_rate_percent": float(wf_metrics.get("rejection_rate_percent", 0)),
            "workflow_completion_rate_percent": float(wf_metrics.get("workflow_completion_rate_percent", 0)),
            "audit_activity_count": audit_activity_count,
            "archive_count": archive_count,
            "retention_compliance_rate": retention_compliance_rate,
            "legal_hold_count": legal_hold_count,
        }

    def _user_public(self, user: dict) -> dict:
        data = serialize_user(user)
        data["permissions"] = permissions_for_role(user.get("role", ""))
        return data

    async def list_companies(self, *, actor: dict, search: str | None) -> list[dict]:
        role = actor.get("role")
        clauses: list[dict] = []
        if role != "admin":
            return []
        if search and search.strip():
            rx = re.escape(search.strip())
            clauses.append(
                {
                    "$or": [
                        {"company_name": {"$regex": rx, "$options": "i"}},
                        {"company_code": {"$regex": rx, "$options": "i"}},
                        {"industry": {"$regex": rx, "$options": "i"}},
                    ]
                }
            )

        match_stage: dict = {}
        if len(clauses) > 1:
            match_stage = {"$and": clauses}
        elif len(clauses) == 1:
            match_stage = clauses[0]

        # Avoid $lookup here: Azure Cosmos DB for MongoDB can return pipeline rows that
        # omit or reshape parent fields. Use find + a separate $group on users instead.
        # Cosmos often excludes `created_at` from the indexing policy, which breaks
        # server-side order-by on that path — sort in memory instead.
        cursor = self.companies.find(match_stage)
        rows: list[dict] = [doc async for doc in cursor]
        _epoch = datetime.min.replace(tzinfo=timezone.utc)
        rows.sort(key=lambda d: d.get("created_at") or _epoch, reverse=True)

        company_ids = [r["_id"] for r in rows if r.get("_id") is not None]
        counts: dict = {}
        if company_ids:
            stats_pipe = [
                {"$match": {"company_id": {"$in": company_ids}}},
                {"$group": {"_id": "$company_id", "employee_count": {"$sum": 1}}},
            ]
            async for s in self.users.aggregate(stats_pipe):
                counts[s["_id"]] = int(s.get("employee_count", 0))

        out: list[dict] = []
        for row in rows:
            cid = row.get("_id")
            ec = counts.get(cid, 0) if cid is not None else 0
            if not row.get("company_name") and not row.get("company_code"):
                continue
            out.append(serialize_company(row, employee_count=ec))
        return out

    async def create_company(self, payload: CompanyCreateRequest, *, actor: dict) -> dict:
        _ = actor
        code = payload.company_code.strip().upper()
        exists = await self.companies.find_one({"company_code": code})
        if exists:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Company code already exists")
        doc = build_company_document(
            company_name=payload.company_name,
            company_code=code,
            industry=payload.industry,
        )
        try:
            res = await self.companies.insert_one(doc)
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Company code already exists",
            ) from None
        created = await self.companies.find_one({"_id": res.inserted_id})
        return serialize_company(created, employee_count=0)

    async def update_company(self, company_id: str, payload: CompanyUpdateRequest, *, actor: dict) -> dict:
        _ = actor
        oid = _oid(company_id, label="company id")
        company = await self.companies.find_one({"_id": oid})
        if company is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
        updates: dict = {"updated_at": datetime.now(timezone.utc)}
        if payload.company_name is not None:
            updates["company_name"] = payload.company_name.strip()
        if payload.industry is not None:
            updates["industry"] = payload.industry.strip()
        if not updates:
            return serialize_company(company)
        await self.companies.update_one({"_id": oid}, {"$set": updates})
        updated = await self.companies.find_one({"_id": oid})
        count = await self.users.count_documents({"company_id": oid})
        return serialize_company(updated, employee_count=count)

    async def toggle_company_active(self, company_id: str, *, actor: dict) -> dict:
        _ = actor
        oid = _oid(company_id, label="company id")
        company = await self.companies.find_one({"_id": oid})
        if company is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company not found")
        new_val = not bool(company.get("is_active", True))
        await self.companies.update_one(
            {"_id": oid},
            {"$set": {"is_active": new_val, "updated_at": datetime.now(timezone.utc)}},
        )
        updated = await self.companies.find_one({"_id": oid})
        count = await self.users.count_documents({"company_id": oid})
        return serialize_company(updated, employee_count=count)

    async def list_users(
        self,
        *,
        actor: dict,
        search: str | None,
        company_id: str | None,
        role: str | None,
    ) -> list[dict]:
        clauses: list[dict] = []
        if actor.get("role") == "admin":
            if company_id:
                clauses.append({"company_id": _oid(company_id, label="company_id")})
        elif company_id:
            clauses.append({"company_id": _oid(company_id, label="company_id")})

        if role and role.strip():
            clauses.append({"role": normalize_role(role.strip())})

        if search and search.strip():
            rx = re.escape(search.strip())
            clauses.append(
                {
                    "$or": [
                        {"email": {"$regex": rx, "$options": "i"}},
                        {"full_name": {"$regex": rx, "$options": "i"}},
                    ]
                }
            )

        match: dict = {}
        if len(clauses) > 1:
            match = {"$and": clauses}
        elif len(clauses) == 1:
            match = clauses[0]

        cursor = self.users.find(match).sort("_id", -1).limit(500)
        items: list[dict] = []
        async for u in cursor:
            if u.get("_id") is None:
                continue
            items.append(self._user_public(u))
        return items

    def _assert_can_assign_role(self, actor_role: str, target_role: str) -> None:
        if target_role not in VALID_ROLES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")
        if actor_role != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        if target_role != "employee":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only employee accounts can be provisioned here",
            )

    async def create_user(self, payload: UserCreateRequest, *, actor: dict) -> dict:
        actor_role = actor.get("role", "")
        nr = normalize_role(payload.role)
        self._assert_can_assign_role(actor_role, nr)

        company_oid: ObjectId | None = None
        if payload.company_id:
            company_oid = _oid(payload.company_id, label="company_id")
            company = await self.companies.find_one({"_id": company_oid})
            if company is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Company not found")

        email = str(payload.email).lower().strip()
        exists = await self.users.find_one({"email": email})
        if exists:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists")

        doc = build_user_document(
            full_name=payload.full_name,
            email=email,
            hashed_password=hash_password(payload.password),
            role=nr,
            company_id=company_oid,
            department=payload.department,
            designation=payload.designation,
            created_by=str(actor["_id"]),
        )
        try:
            ins = await self.users.insert_one(doc)
        except DuplicateKeyError:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists") from None
        created = await self.users.find_one({"_id": ins.inserted_id})
        await create_audit_log(
            self.db,
            event_type="employee_created",
            entity_type="user",
            entity_id=str(ins.inserted_id),
            transaction_id=None,
            user=serialize_user(actor),
            metadata={"email": email, "role": nr},
        )
        return self._user_public(created)

    async def get_user(self, user_id: str, *, actor: dict) -> dict:
        oid = _oid(user_id, label="user id")
        u = await self.users.find_one({"_id": oid})
        if u is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if actor.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return self._user_public(u)

    async def update_user(self, user_id: str, payload: UserUpdateRequest, *, actor: dict) -> dict:
        oid = _oid(user_id, label="user id")
        u = await self.users.find_one({"_id": oid})
        if u is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        actor_role = actor.get("role", "")
        if str(actor["_id"]) == user_id and (
            payload.role is not None or payload.company_id is not None
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot change your own role or company",
            )
        if actor_role != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

        if payload.role is not None:
            nr = normalize_role(payload.role)
            self._assert_can_assign_role(actor_role, nr)

        updates: dict = {"updated_at": datetime.now(timezone.utc)}
        if payload.full_name is not None:
            updates["full_name"] = payload.full_name.strip()
        if payload.role is not None:
            updates["role"] = normalize_role(payload.role)
        if payload.department is not None:
            updates["department"] = payload.department.strip()
        if payload.designation is not None:
            updates["designation"] = payload.designation.strip()
        if payload.company_id is not None:
            new_c = _oid(payload.company_id, label="company_id")
            if await self.companies.find_one({"_id": new_c}) is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Company not found")
            updates["company_id"] = new_c

        if not updates:
            return self._user_public(u)

        await self.users.update_one({"_id": oid}, {"$set": updates})
        fresh = await self.users.find_one({"_id": oid})
        await create_audit_log(
            self.db,
            event_type="employee_updated",
            entity_type="user",
            entity_id=user_id,
            transaction_id=None,
            user=serialize_user(actor),
            metadata={"updated_fields": [k for k in updates if k != "updated_at"]},
        )
        return self._user_public(fresh)

    async def reset_password(self, user_id: str, new_password: str, *, actor: dict) -> dict:
        oid = _oid(user_id, label="user id")
        u = await self.users.find_one({"_id": oid})
        if u is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if actor.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        await self.users.update_one(
            {"_id": oid},
            {
                "$set": {
                    "hashed_password": hash_password(new_password),
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
        await create_audit_log(
            self.db,
            event_type="password_reset",
            entity_type="user",
            entity_id=user_id,
            transaction_id=None,
            user=serialize_user(actor),
            metadata={"target_user_id": user_id},
        )
        return {"success": True, "message": "Password updated"}

    async def toggle_user_status(self, user_id: str, *, actor: dict) -> dict:
        oid = _oid(user_id, label="user id")
        u = await self.users.find_one({"_id": oid})
        if u is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if str(actor["_id"]) == user_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot change your own status here")
        if actor.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        if u.get("role") == "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrator accounts cannot be deactivated here",
            )

        new_val = not bool(u.get("is_active", True))
        await self.users.update_one(
            {"_id": oid},
            {"$set": {"is_active": new_val, "updated_at": datetime.now(timezone.utc)}},
        )
        fresh = await self.users.find_one({"_id": oid})
        return self._user_public(fresh)

    async def delete_user(self, user_id: str, *, actor: dict) -> dict:
        oid = _oid(user_id, label="user id")
        u = await self.users.find_one({"_id": oid})
        if u is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if str(actor["_id"]) == user_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete your own account")
        if actor.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        if u.get("role") == "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrator accounts cannot be deleted",
            )

        await self.users.delete_one({"_id": oid})
        return {"success": True, "message": "User deleted"}
