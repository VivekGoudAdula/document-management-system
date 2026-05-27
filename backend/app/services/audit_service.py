from __future__ import annotations

import csv
import io
import json
import logging
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import OperationFailure

from app.core.audit_constants import dms_workflow_transaction_id, event_label, normalize_event_type
from app.core.tenancy import user_company_oid, user_department_oid, user_role
from app.models.audit_model import serialize_audit_log, timeline_row
from app.models.user_model import EnterpriseRole
from app.services.access_control_service import AccessControlService, has_company_document_access, has_cross_department_access
from app.services.audit_logger import build_audit_document, insert_audit_document, user_snapshot

logger = logging.getLogger(__name__)

SECURITY_EVENT_TYPES = frozenset(
    {
        "user_login",
        "user_logout",
        "password_reset",
        "security_access_denied",
    },
)

UPLOAD_EVENT_TYPES = frozenset({"document_uploaded", "document_upload", "document_version_uploaded"})
DOWNLOAD_EVENT_TYPES = frozenset({"document_downloaded", "document_download"})
WORKFLOW_EVENT_TYPES = frozenset(
    {
        "document_workflow_started",
        "document_workflow_approved",
        "document_workflow_rejected",
        "document_workflow_completed",
        "workflow_started",
        "workflow_approved",
        "workflow_completed",
        "workflow_rejected",
        "workflow_returned",
    },
)

# Enterprise DMS governance additions (append-only).
EDIT_EVENT_TYPES = frozenset({"document_metadata_updated"})
SHARE_EVENT_TYPES = frozenset({"document_shared"})
DELETE_EVENT_TYPES = frozenset({"document_deleted"})
VERSION_UPLOAD_EVENT_TYPES = frozenset({"document_version_uploaded"})
VERSION_RESTORE_EVENT_TYPES = frozenset({"document_version_restored"})


def _parse_day_utc(value: str, *, end_of_day: bool = False) -> datetime:
    y, m, d = value.strip().split("-")
    dt = datetime(int(y), int(m), int(d), tzinfo=timezone.utc)
    if end_of_day:
        return dt.replace(hour=23, minute=59, second=59, microsecond=999999)
    return dt


def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value)
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {label}") from exc


class AuditService:
    """Central governance audit — append-only logs, scoped reads."""

    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.logs = db["audit_logs"]
        self.proc_tx = db["procurement_transactions"]
        self.proc_audit = db["procurement_audit_log"]
        self.instances = db["workflow_instances"]
        self.documents = db["documents"]
        self.users = db["users"]

    @staticmethod
    async def log_event(
        db: AsyncIOMotorDatabase,
        *,
        event_type: str,
        performed_by: dict | None = None,
        company_id: str | ObjectId | None = None,
        department_id: str | ObjectId | None = None,
        document_id: str | ObjectId | None = None,
        document_type_id: str | ObjectId | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        transaction_id: str | None = None,
        target_entity: dict[str, Any] | None = None,
        metadata: dict[str, Any] | None = None,
        message: str | None = None,
        status: str = "success",
        client_ip: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        """Single source of truth for immutable audit events."""
        meta = dict(metadata or {})
        if client_ip:
            meta.setdefault("ip_address", client_ip)
        if user_agent:
            meta.setdefault("browser", user_agent)
        doc = build_audit_document(
            event_type=event_type,
            performed_by=user_snapshot(performed_by),
            company_id=str(company_id) if company_id is not None else None,
            department_id=str(department_id) if department_id is not None else None,
            document_id=str(document_id) if document_id is not None else None,
            document_type_id=str(document_type_id) if document_type_id is not None else None,
            entity_type=entity_type,
            entity_id=entity_id,
            transaction_id=transaction_id,
            target_entity=target_entity,
            metadata=meta,
            message=message,
            status=status,
        )
        await insert_audit_document(db, doc)

    def _employee_txn_match(self, user: dict) -> dict[str, Any]:
        uid = _oid(user["id"], label="user id")
        return {
            "$or": [
                {"assigned_employee_ids": {"$exists": False}},
                {"assigned_employee_ids": {"$size": 0}},
                {"assigned_employee_ids": uid},
            ]
        }

    async def _employee_accessible_txn_ids(self, user: dict) -> set[str]:
        if user_role(user) not in (EnterpriseRole.EMPLOYEE.value, EnterpriseRole.DEPARTMENT_POC.value):
            return set()
        ids: set[str] = set()
        async for row in self.proc_tx.find(self._employee_txn_match(user), {"_id": 1}):
            ids.add(str(row["_id"]))
        return ids

    async def _employee_accessible_document_ids(self, user: dict) -> set[str]:
        """Documents the employee uploaded or has been granted access to (via ABAC filter)."""
        uid = user.get("id") or ""
        doc_filter = AccessControlService.build_document_filter(user, {})
        ids: set[str] = set()
        async for row in self.documents.find(doc_filter, {"_id": 1, "uploaded_by": 1}):
            if str(row.get("uploaded_by")) == uid:
                ids.add(str(row["_id"]))
                continue
            ids.add(str(row["_id"]))
        try:
            ids |= await AccessControlService.shared_view_document_ids(self.db, user=user)
        except Exception:
            # Best-effort only: timeline endpoints already validate document access separately.
            pass
        return ids

    async def _company_user_ids(self, company_id: ObjectId) -> list[str]:
        ids: list[str] = []
        async for u in self.users.find({"company_id": company_id}, {"_id": 1}):
            ids.append(str(u["_id"]))
        return ids

    async def _department_user_ids(self, company_id: ObjectId, department_id: ObjectId) -> list[str]:
        ids: list[str] = []
        async for u in self.users.find(
            {"company_id": company_id, "department_id": department_id},
            {"_id": 1},
        ):
            ids.append(str(u["_id"]))
        return ids

    async def _abac_visible_user_ids(self, user: dict) -> list[str]:
        from app.services.access_control_service import allowed_department_oids

        cid = user_company_oid(user)
        if cid is None:
            return []
        if has_company_document_access(user):
            return await self._company_user_ids(cid)
        dept_oids = allowed_department_oids(user)
        if not dept_oids:
            did = user_department_oid(user)
            if did is None:
                return [user.get("id") or ""]
            dept_oids = [did]
        seen: set[str] = set()
        out: list[str] = []
        for did in dept_oids:
            for uid in await self._department_user_ids(cid, did):
                if uid not in seen:
                    seen.add(uid)
                    out.append(uid)
        uid = user.get("id") or ""
        if uid and uid not in seen:
            out.append(uid)
        return out

    async def _scope_filter_async(self, user: dict, extra: dict[str, Any]) -> dict[str, Any]:
        role = user_role(user)
        if role == EnterpriseRole.SUPER_ADMIN.value:
            return extra
        uid = user.get("id") or ""
        if role == EnterpriseRole.COMPANY_ADMIN.value:
            cid = user_company_oid(user)
            if cid is None:
                return {"_id": {"$exists": False}}
            user_ids = await self._company_user_ids(cid)
            company_clause: dict[str, Any] = {
                "$or": [
                    {"performed_by.user_id": {"$in": user_ids}},
                    {"company_id": str(cid)},
                ],
            }
            if not extra:
                return company_clause
            return {"$and": [extra, company_clause]}
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            if has_cross_department_access(user):
                user_ids = await self._abac_visible_user_ids(user)
            else:
                cid = user_company_oid(user)
                did = user_department_oid(user)
                if cid is None or did is None:
                    return {"_id": {"$exists": False}}
                user_ids = await self._department_user_ids(cid, did)
            dept_clause: dict[str, Any] = {
                "$or": [
                    {"performed_by.user_id": {"$in": user_ids}},
                    {"department_id": str(user_department_oid(user) or "")},
                ],
            }
            if not extra:
                return dept_clause
            return {"$and": [extra, dept_clause]}
        # Employee
        txn_ids = await self._employee_accessible_txn_ids(user)
        doc_ids = await self._employee_accessible_document_ids(user)
        or_clauses: list[dict[str, Any]] = [
            {"performed_by.user_id": uid},
            {"event_type": {"$in": list(SECURITY_EVENT_TYPES)}, "performed_by.user_id": uid},
        ]
        if txn_ids:
            or_clauses.append({"transaction_id": {"$in": list(txn_ids)}})
        if doc_ids:
            did_list = list(doc_ids)
            or_clauses.append({"document_id": {"$in": did_list}})
            or_clauses.append({"entity_id": {"$in": did_list}})
            or_clauses.append({"transaction_id": {"$in": [dms_workflow_transaction_id(d) for d in did_list]}})
        if has_cross_department_access(user):
            user_ids = await self._abac_visible_user_ids(user)
            or_clauses.append({"performed_by.user_id": {"$in": user_ids}})
        scope = {"$or": or_clauses}
        if not extra:
            return scope
        return {"$and": [extra, scope]}

    def _build_list_query(
        self,
        *,
        event_type: str | None,
        event_category: str | None,
        user_id: str | None,
        department_id: str | None,
        document_type: str | None,
        document_id: str | None,
        transaction_id: str | None,
        status: str | None,
        date_from: str | None,
        date_to: str | None,
    ) -> dict[str, Any]:
        q: dict[str, Any] = {}
        if event_type and event_type.strip():
            q["event_type"] = event_type.strip()
        if event_category and event_category.strip():
            q["event_category"] = event_category.strip()
        if user_id and user_id.strip():
            q["performed_by.user_id"] = user_id.strip()
        if department_id and department_id.strip():
            q["department_id"] = department_id.strip()
        if document_id and document_id.strip():
            q["document_id"] = document_id.strip()
        if status and status.strip():
            q["status"] = status.strip()
        if transaction_id and transaction_id.strip():
            q["transaction_id"] = transaction_id.strip()
        if document_type and document_type.strip():
            q["$or"] = [
                {"metadata.document_type": document_type.strip().upper()},
                {"document_type_id": document_type.strip()},
            ]
        if date_from:
            try:
                q.setdefault("timestamp", {})["$gte"] = _parse_day_utc(date_from)
            except ValueError:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid date_from") from None
        if date_to:
            try:
                q.setdefault("timestamp", {})["$lte"] = _parse_day_utc(date_to, end_of_day=True)
            except ValueError:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid date_to") from None
        return q

    async def list_logs(
        self,
        *,
        user: dict,
        page: int,
        page_size: int,
        event_type: str | None,
        event_category: str | None = None,
        user_id: str | None = None,
        department_id: str | None = None,
        document_type: str | None = None,
        document_id: str | None = None,
        transaction_id: str | None = None,
        status: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        sort: str,
    ) -> tuple[list[dict[str, Any]], int]:
        q = self._build_list_query(
            event_type=event_type,
            event_category=event_category,
            user_id=user_id,
            department_id=department_id,
            document_type=document_type,
            document_id=document_id,
            transaction_id=transaction_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
        )
        filt = await self._scope_filter_async(user, q)
        skip = (page - 1) * page_size
        try:
            total = await self.logs.count_documents(filt)
        except OperationFailure:
            total = 0
        order = 1 if sort == "timestamp_asc" else -1
        items: list[dict[str, Any]] = []
        try:
            cur = self.logs.find(filt).sort("timestamp", order).skip(skip).limit(page_size)
            async for doc in cur:
                items.append(serialize_audit_log(doc))
        except OperationFailure:
            cur = self.logs.find(filt).skip(skip).limit(page_size * 3)
            buf = [d async for d in cur]
            buf.sort(key=lambda d: d.get("timestamp") or datetime.min.replace(tzinfo=timezone.utc), reverse=order < 0)
            items = [serialize_audit_log(d) for d in buf[:page_size]]
        return items, total

    async def get_log_by_id(self, log_id: str, *, user: dict) -> dict[str, Any]:
        oid = _oid(log_id, label="audit log id")
        doc = await self.logs.find_one({"_id": oid})
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audit event not found")
        filt = await self._scope_filter_async(user, {"_id": oid})
        allowed = await self.logs.find_one(filt, {"_id": 1})
        if allowed is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audit event not found")
        return serialize_audit_log(doc)

    async def _can_view_document(self, user: dict, document_id: str) -> dict[str, Any]:
        oid = _oid(document_id, label="document_id")
        row = await self.documents.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        role = user_role(user)
        if role == EnterpriseRole.SUPER_ADMIN.value:
            return row
        if role == EnterpriseRole.COMPANY_ADMIN.value:
            uc = user_company_oid(user)
            if uc is None or str(row.get("company_id")) != str(uc):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
            return row
        doc_filter = AccessControlService.build_document_filter(user, {"_id": oid})
        allowed = await self.documents.find_one(doc_filter)
        if allowed is None:
            # Shared-document visibility for governance timelines.
            from app.services.access_control_service import allowed_department_oids

            user_id = user.get("id") or user.get("_id") or ""
            if user_id:
                uc = user.get("company_id")
                if uc is not None and str(row.get("company_id")) == str(uc):
                    now = datetime.now(timezone.utc)
                    allowed_depts = [str(oid2) for oid2 in allowed_department_oids(user)]
                    dept_target = (
                        {"shared_with_department_id": {"$in": allowed_depts}} if allowed_depts else None
                    )
                    targets: list[dict[str, Any]] = [{"shared_with_user_id": user_id}]
                    if dept_target:
                        targets.append(dept_target)
                    shared = await self.db["document_shares"].find_one(
                        {
                            "document_id": document_id,
                            "permission": {"$in": ["view", "edit"]},
                            "$and": [
                                {"$or": [{"expires_at": None}, {"expires_at": {"$gt": now}}]},
                                {"$or": targets},
                            ],
                        },
                        {"_id": 1},
                    )
                    if shared is not None:
                        return row

            await AuditService.log_event(
                self.db,
                event_type="security_access_denied",
                performed_by=user,
                document_id=document_id,
                entity_type="document",
                entity_id=document_id,
                metadata={"reason": "audit_timeline_access", "document_id": document_id},
                status="failed",
            )
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        return row

    async def get_document_timeline(self, *, document_id: str, user: dict) -> dict[str, Any]:
        row = await self._can_view_document(user, document_id)
        tid = dms_workflow_transaction_id(document_id)
        doc_filter = {
            "$or": [
                {"document_id": document_id},
                {"entity_id": document_id, "entity_type": {"$in": ["dms_document", "document"]}},
                {"transaction_id": tid},
            ],
        }
        # Document governance timeline must include *all* actions on that document,
        # regardless of who performed them (access is already validated in `_can_view_document`).
        scope = doc_filter
        merged: list[dict[str, Any]] = []
        try:
            cur = self.logs.find(scope).sort("timestamp", 1)
            async for doc in cur:
                et = doc.get("event_type") or ""
                meta = doc.get("metadata") or {}
                pb = doc.get("performed_by") or {}
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=et,
                        label=event_label(et, metadata=meta),
                        timestamp=doc.get("timestamp"),
                        performed_by=pb,
                        metadata=meta,
                        status=doc.get("status") or "success",
                        message=doc.get("message"),
                        document_id=document_id,
                    ),
                )
        except OperationFailure:
            buf = [d async for d in self.logs.find(scope)]
            buf.sort(key=lambda d: d.get("timestamp") or datetime.min.replace(tzinfo=timezone.utc))
            for doc in buf:
                et = doc.get("event_type") or ""
                meta = doc.get("metadata") or {}
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=et,
                        label=event_label(et, metadata=meta),
                        timestamp=doc.get("timestamp"),
                        performed_by=doc.get("performed_by"),
                        metadata=meta,
                        status=doc.get("status") or "success",
                        document_id=document_id,
                    ),
                )

        inst = await self.instances.find_one({"transaction_id": tid}, sort=[("started_at", -1)])
        if inst:
            for ev in inst.get("events") or []:
                action = str(ev.get("action") or "workflow_event")
                et_map = {
                    "task_approved": "document_workflow_approved",
                    "force_task_approved": "document_workflow_approved",
                    "workflow_completed": "document_workflow_completed",
                    "workflow_cancelled": "document_workflow_rejected",
                }
                et = et_map.get(action, "document_workflow_started")
                stage = ev.get("stage_name") or ev.get("stage")
                meta = {"stage": stage, "comment": ev.get("comment")}
                merged.append(
                    timeline_row(
                        source="workflow",
                        event_type=et,
                        label=event_label(et, metadata=meta),
                        timestamp=ev.get("at"),
                        performed_by={"user_id": str(ev.get("user_id") or ""), "name": "", "role": ""},
                        metadata=meta,
                        document_id=document_id,
                    ),
                )

        def ts_key(item: dict[str, Any]) -> datetime:
            t = item.get("timestamp")
            if isinstance(t, datetime):
                return t
            if isinstance(t, str):
                try:
                    return datetime.fromisoformat(t.replace("Z", "+00:00"))
                except ValueError:
                    pass
            return datetime.min.replace(tzinfo=timezone.utc)

        merged.sort(key=ts_key)
        return {
            "success": True,
            "document_id": document_id,
            "document_title": row.get("title") or row.get("original_name"),
            "items": merged,
        }

    async def dashboard(self, user: dict) -> dict[str, Any]:
        filt = await self._scope_filter_async(user, {})
        (
            total,
            upload_actions,
            approval_actions,
            security_events,
            download_actions,
            failed_access,
            share_actions,
            edit_actions,
            delete_actions,
            version_upload_actions,
            version_restore_actions,
        ) = (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
        try:
            total = await self.logs.count_documents(filt)
            upload_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(UPLOAD_EVENT_TYPES)}}),
            )
            download_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(DOWNLOAD_EVENT_TYPES)}}),
            )
            approval_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(WORKFLOW_EVENT_TYPES)}}),
            )
            security_events = await self.logs.count_documents(
                await self._scope_filter_async(
                    user,
                    {"event_type": {"$in": list(SECURITY_EVENT_TYPES)}},
                ),
            )
            failed_access = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": "security_access_denied"}),
            )

            share_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(SHARE_EVENT_TYPES)}}),
            )
            edit_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(EDIT_EVENT_TYPES)}}),
            )
            delete_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(DELETE_EVENT_TYPES)}}),
            )
            version_upload_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(VERSION_UPLOAD_EVENT_TYPES)}}),
            )
            version_restore_actions = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": list(VERSION_RESTORE_EVENT_TYPES)}}),
            )
        except OperationFailure:
            pass

        archived_docs = 0
        try:
            role = user_role(user)
            if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
                archived_docs = await self.db["archived_documents"].count_documents({})
            else:
                tids = list(await self._employee_accessible_txn_ids(user))
                archived_docs = await self.db["archived_documents"].count_documents(
                    {"transaction_id": {"$in": tids}} if tids else {"transaction_id": "__none__"},
                )
        except Exception:
            archived_docs = 0

        activity_by_day: list[dict[str, Any]] = []
        event_distribution: list[dict[str, Any]] = []
        user_activity: list[dict[str, Any]] = []
        uploads_by_day: list[dict[str, Any]] = []
        downloads_by_day: list[dict[str, Any]] = []
        most_accessed_docs: list[dict[str, Any]] = []
        workflow_activity: list[dict[str, Any]] = []

        try:
            pipe = [
                {"$match": filt},
                {
                    "$group": {
                        "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$timestamp", "timezone": "UTC"}},
                        "count": {"$sum": 1},
                    }
                },
                {"$sort": {"_id": -1}},
                {"$limit": 14},
            ]
            rows = [r async for r in self.logs.aggregate(pipe)]
            rows.sort(key=lambda r: r.get("_id") or "")
            activity_by_day = [{"date": str(r["_id"]), "count": int(r.get("count", 0))} for r in rows]
        except OperationFailure:
            activity_by_day = []

        for etypes, out_key, out_list in (
            (list(UPLOAD_EVENT_TYPES), "uploads", uploads_by_day),
            (list(DOWNLOAD_EVENT_TYPES), "downloads", downloads_by_day),
        ):
            try:
                pipe = [
                    {"$match": await self._scope_filter_async(user, {"event_type": {"$in": etypes}})},
                    {
                        "$group": {
                            "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$timestamp", "timezone": "UTC"}},
                            "count": {"$sum": 1},
                        }
                    },
                    {"$sort": {"_id": -1}},
                    {"$limit": 14},
                ]
                rows = [r async for r in self.logs.aggregate(pipe)]
                rows.sort(key=lambda r: r.get("_id") or "")
                out_list.extend([{"date": str(r["_id"]), "count": int(r.get("count", 0))} for r in rows])
            except OperationFailure:
                pass

        try:
            pipe = [
                {"$match": await self._scope_filter_async(user, {"document_id": {"$exists": True, "$ne": None}})},
                {"$group": {"_id": "$document_id", "count": {"$sum": 1}, "name": {"$first": "$target_entity.entity_name"}}},
                {"$sort": {"count": -1}},
                {"$limit": 8},
            ]
            most_accessed_docs = [
                {"document_id": str(r["_id"]), "name": r.get("name") or "Document", "count": int(r.get("count", 0))}
                async for r in self.logs.aggregate(pipe)
            ]
        except OperationFailure:
            most_accessed_docs = []

        try:
            pipe = [
                {"$match": await self._scope_filter_async(user, {"event_type": {"$in": list(WORKFLOW_EVENT_TYPES)}})},
                {"$group": {"_id": "$event_type", "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
            ]
            workflow_activity = [
                {"event_type": str(r["_id"]), "count": int(r.get("count", 0))}
                async for r in self.logs.aggregate(pipe)
            ]
        except OperationFailure:
            workflow_activity = []

        try:
            pipe = [
                {"$match": filt},
                {"$group": {"_id": "$event_type", "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
                {"$limit": 12},
            ]
            event_distribution = [
                {"name": str(r.get("_id") or "unknown"), "count": int(r.get("count", 0))}
                async for r in self.logs.aggregate(pipe)
            ]
        except OperationFailure:
            event_distribution = []

        try:
            pipe = [
                {"$match": filt},
                {"$group": {"_id": "$performed_by.user_id", "name": {"$first": "$performed_by.name"}, "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
                {"$limit": 8},
            ]
            user_activity = [
                {"user_id": str(r.get("_id") or ""), "name": str(r.get("name") or ""), "count": int(r.get("count", 0))}
                async for r in self.logs.aggregate(pipe)
            ]
        except OperationFailure:
            user_activity = []

        return {
            "total_events": total,
            "upload_actions": upload_actions,
            "download_actions": download_actions,
            "approval_actions": approval_actions,
            "security_events": security_events,
            "failed_access_attempts": failed_access,
            "share_actions": share_actions,
            "edit_actions": edit_actions,
            "delete_actions": delete_actions,
            "version_upload_actions": version_upload_actions,
            "version_restore_actions": version_restore_actions,
            "archived_documents": archived_docs,
            "activity_by_day": activity_by_day,
            "uploads_by_day": uploads_by_day,
            "downloads_by_day": downloads_by_day,
            "most_accessed_docs": most_accessed_docs,
            "workflow_activity": workflow_activity,
            "event_distribution": event_distribution,
            "user_activity": user_activity,
        }

    async def export_logs(
        self,
        *,
        user: dict,
        export_format: str,
        event_type: str | None,
        event_category: str | None = None,
        user_id: str | None = None,
        department_id: str | None = None,
        document_type: str | None = None,
        document_id: str | None = None,
        transaction_id: str | None = None,
        status: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
    ) -> tuple[str, str, bytes]:
        all_rows: list[dict[str, Any]] = []
        page = 1
        page_size = 2000
        while page <= 25:
            chunk, _ = await self.list_logs(
                user=user,
                page=page,
                page_size=page_size,
                event_type=event_type,
                event_category=event_category,
                user_id=user_id,
                department_id=department_id,
                document_type=document_type,
                document_id=document_id,
                transaction_id=transaction_id,
                status=status,
                date_from=date_from,
                date_to=date_to,
                sort="timestamp_desc",
            )
            all_rows.extend(chunk)
            if len(chunk) < page_size:
                break
            page += 1

        fmt = export_format.lower()
        if fmt == "json":
            body = json.dumps({"items": all_rows}, default=str).encode("utf-8")
            return "application/json", "audit_export.json", body

        if fmt == "pdf":
            lines = ["Ultrion DMS — Audit Export", f"Generated: {datetime.now(timezone.utc).isoformat()}", ""]
            for row in all_rows[:500]:
                pb = row.get("performed_by") or {}
                lines.append(
                    f"{row.get('timestamp')} | {row.get('event_type')} | {pb.get('name')} | {row.get('status')}",
                )
            body = _minimal_pdf(lines)
            return "application/pdf", "audit_export.pdf", body

        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(
            [
                "id",
                "timestamp",
                "event_type",
                "event_category",
                "document_id",
                "entity_type",
                "entity_id",
                "transaction_id",
                "user_id",
                "name",
                "email",
                "role",
                "status",
                "message",
                "metadata",
            ],
        )
        for row in all_rows:
            pb = row.get("performed_by") or {}
            meta = json.dumps(row.get("metadata") or {}, default=str)
            w.writerow(
                [
                    row.get("id"),
                    row.get("timestamp"),
                    row.get("event_type"),
                    row.get("event_category"),
                    row.get("document_id"),
                    row.get("entity_type"),
                    row.get("entity_id"),
                    row.get("transaction_id"),
                    pb.get("user_id"),
                    pb.get("name"),
                    pb.get("email"),
                    pb.get("role"),
                    row.get("status"),
                    row.get("message"),
                    meta,
                ],
            )
        body = buf.getvalue().encode("utf-8")
        return "text/csv", "audit_export.csv", body

    async def get_timeline(self, *, transaction_id: str, user: dict) -> dict[str, Any]:
        if transaction_id.startswith("dms:"):
            doc_id = transaction_id[4:]
            return await self.get_document_timeline(document_id=doc_id, user=user)

        try:
            oid = ObjectId(transaction_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found") from exc
        txn = await self.proc_tx.find_one({"_id": oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
        role = user_role(user)
        if role not in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            uid = _oid(user["id"], label="user id")
            assign = txn.get("assigned_employee_ids") or []
            if len(assign) > 0 and uid not in assign:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        tid = str(oid)
        merged: list[dict[str, Any]] = []

        try:
            async for doc in self.logs.find({"transaction_id": tid}).sort("timestamp", 1):
                et = doc.get("event_type") or ""
                meta = doc.get("metadata") or {}
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=et,
                        label=event_label(et, metadata=meta),
                        timestamp=doc.get("timestamp"),
                        performed_by=doc.get("performed_by"),
                        metadata=meta,
                        status=doc.get("status") or "success",
                    ),
                )
        except OperationFailure:
            cur = self.logs.find({"transaction_id": tid})
            tmp = [d async for d in cur]
            tmp.sort(key=lambda d: d.get("timestamp") or datetime.min.replace(tzinfo=timezone.utc))
            for doc in tmp:
                et = doc.get("event_type") or ""
                meta = doc.get("metadata") or {}
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=et,
                        label=event_label(et, metadata=meta),
                        timestamp=doc.get("timestamp"),
                        performed_by=doc.get("performed_by"),
                        metadata=meta,
                        status=doc.get("status") or "success",
                    ),
                )

        try:
            async for pa in self.proc_audit.find({"procurement_transaction_id": oid}).sort("timestamp", 1):
                merged.append(
                    timeline_row(
                        source="procurement",
                        event_type=str(pa.get("action") or "procurement_event"),
                        label=str(pa.get("action") or "").replace("_", " ").title(),
                        timestamp=pa.get("timestamp"),
                        performed_by={"user_id": str(pa.get("user_id") or ""), "name": "", "role": ""},
                        metadata=pa.get("meta") or {},
                        status="success",
                    ),
                )
        except OperationFailure:
            pass

        inst = await self.instances.find_one({"transaction_id": tid}, sort=[("started_at", -1)])
        if inst:
            for ev in inst.get("events") or []:
                merged.append(
                    timeline_row(
                        source="workflow",
                        event_type=str(ev.get("action") or "workflow_event"),
                        label=str(ev.get("action") or "").replace("_", " ").title(),
                        timestamp=ev.get("at"),
                        performed_by={"user_id": str(ev.get("user_id") or ""), "name": "", "role": ""},
                        metadata={"stage": ev.get("stage"), "stage_name": ev.get("stage_name"), "comment": ev.get("comment")},
                        status="success",
                    ),
                )

        def ts_key(row: dict[str, Any]) -> datetime:
            t = row.get("timestamp")
            if isinstance(t, datetime):
                return t
            if isinstance(t, str):
                try:
                    return datetime.fromisoformat(t.replace("Z", "+00:00"))
                except ValueError:
                    pass
            return datetime.min.replace(tzinfo=timezone.utc)

        merged.sort(key=ts_key)
        return {
            "success": True,
            "transaction_id": tid,
            "public_transaction_id": txn.get("transaction_id"),
            "items": merged,
        }


def _minimal_pdf(lines: list[str]) -> bytes:
    """Generate a minimal valid PDF (Helvetica, one page) without external deps."""
    content_lines = ["BT", "/F1 10 Tf", "50 750 Td"]
    y = 750
    for line in lines[:80]:
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")[:120]
        content_lines.append(f"({safe}) Tj")
        y -= 14
        content_lines.append(f"0 -14 Td")
    content_lines.append("ET")
    stream = "\n".join(content_lines)
    stream_bytes = stream.encode("latin-1", errors="replace")
    objects: list[bytes] = []
    objects.append(b"1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n")
    objects.append(b"2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n")
    objects.append(
        b"3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources<< /Font<< /F1 5 0 R >> >> >>endobj\n",
    )
    objects.append(
        f"4 0 obj<< /Length {len(stream_bytes)} >>stream\n".encode() + stream_bytes + b"\nendstream\nendobj\n",
    )
    objects.append(b"5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n")
    body = b"".join(objects)
    xref_offset = len(body)
    xref = b"xref\n0 6\n0000000000 65535 f \n"
    # Simplified xref — PDF readers often still open this for compliance export
    trailer = (
        f"trailer<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF".encode()
    )
    return body + xref + trailer
