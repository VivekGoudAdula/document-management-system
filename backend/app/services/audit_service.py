from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import OperationFailure

from app.models.audit_model import serialize_audit_log, timeline_row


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
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.logs = db["audit_logs"]
        self.proc_tx = db["procurement_transactions"]
        self.proc_audit = db["procurement_audit_log"]
        self.instances = db["workflow_instances"]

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
        if user.get("role") != "employee":
            return set()
        ids: set[str] = set()
        async for row in self.proc_tx.find(self._employee_txn_match(user), {"_id": 1}):
            ids.add(str(row["_id"]))
        return ids

    async def _scope_filter_async(self, user: dict, extra: dict[str, Any]) -> dict[str, Any]:
        if user.get("role") == "admin":
            return extra
        uid = user.get("id") or ""
        txn_ids = await self._employee_accessible_txn_ids(user)
        security_types = {"user_login", "user_logout", "password_reset"}
        or_clauses: list[dict[str, Any]] = [
            {"performed_by.user_id": uid},
            {"event_type": {"$in": list(security_types)}, "performed_by.user_id": uid},
        ]
        if txn_ids:
            or_clauses.append({"transaction_id": {"$in": list(txn_ids)}})
        scope: dict[str, Any] = {"$or": or_clauses}
        if not extra:
            return scope
        return {"$and": [extra, scope]}

    async def list_logs(
        self,
        *,
        user: dict,
        page: int,
        page_size: int,
        event_type: str | None,
        user_id: str | None,
        document_type: str | None,
        transaction_id: str | None,
        status: str | None,
        date_from: str | None,
        date_to: str | None,
        sort: str,
    ) -> tuple[list[dict[str, Any]], int]:
        q: dict[str, Any] = {}
        if event_type and event_type.strip():
            q["event_type"] = event_type.strip()
        if user_id and user_id.strip():
            q["performed_by.user_id"] = user_id.strip()
        if status and status.strip():
            q["status"] = status.strip()
        if transaction_id and transaction_id.strip():
            q["transaction_id"] = transaction_id.strip()
        if document_type and document_type.strip():
            q["metadata.document_type"] = document_type.strip().upper()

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
            # Cosmos: fallback without sort if index missing
            cur = self.logs.find(filt).skip(skip).limit(page_size * 3)
            buf = [d async for d in cur]
            buf.sort(key=lambda d: d.get("timestamp") or datetime.min.replace(tzinfo=timezone.utc), reverse=order < 0)
            items = [serialize_audit_log(d) for d in buf[:page_size]]
        return items, total

    async def dashboard(self, user: dict) -> dict[str, Any]:
        filt = await self._scope_filter_async(user, {})
        total = 0
        upload_actions = approval_actions = security_events = 0
        try:
            total = await self.logs.count_documents(filt)
            upload_actions = await self.logs.count_documents(await self._scope_filter_async(user, {"event_type": "document_upload"}))
            approval_actions = await self.logs.count_documents(
                await self._scope_filter_async(
                    user,
                    {"event_type": {"$in": ["workflow_approved", "workflow_completed", "workflow_rejected"]}},
                ),
            )
            security_events = await self.logs.count_documents(
                await self._scope_filter_async(user, {"event_type": {"$in": ["user_login", "user_logout", "password_reset"]}}),
            )
        except OperationFailure:
            pass

        archived_docs = 0
        try:
            if user.get("role") == "admin":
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

        try:
            pipe = [
                {"$match": filt},
                {"$group": {"_id": "$event_type", "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
                {"$limit": 10},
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
            "approval_actions": approval_actions,
            "security_events": security_events,
            "archived_documents": archived_docs,
            "activity_by_day": activity_by_day,
            "event_distribution": event_distribution,
            "user_activity": user_activity,
        }

    async def export_logs(
        self,
        *,
        user: dict,
        export_format: str,
        event_type: str | None,
        user_id: str | None,
        document_type: str | None,
        transaction_id: str | None,
        status: str | None,
        date_from: str | None,
        date_to: str | None,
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
                user_id=user_id,
                document_type=document_type,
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

        if export_format.lower() == "json":
            body = json.dumps({"items": all_rows}, default=str).encode("utf-8")
            return "application/json", "audit_export.json", body

        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(
            ["id", "timestamp", "event_type", "entity_type", "entity_id", "transaction_id", "user_id", "name", "role", "status", "metadata"],
        )
        for row in all_rows:
            pb = row.get("performed_by") or {}
            meta = json.dumps(row.get("metadata") or {}, default=str)
            w.writerow(
                [
                    row.get("id"),
                    row.get("timestamp"),
                    row.get("event_type"),
                    row.get("entity_type"),
                    row.get("entity_id"),
                    row.get("transaction_id"),
                    pb.get("user_id"),
                    pb.get("name"),
                    pb.get("role"),
                    row.get("status"),
                    meta,
                ],
            )
        body = buf.getvalue().encode("utf-8")
        return "text/csv", "audit_export.csv", body

    async def get_timeline(self, *, transaction_id: str, user: dict) -> dict[str, Any]:
        try:
            oid = ObjectId(transaction_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found") from exc
        txn = await self.proc_tx.find_one({"_id": oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
        if user.get("role") != "admin":
            uid = _oid(user["id"], label="user id")
            assign = txn.get("assigned_employee_ids") or []
            if len(assign) > 0 and uid not in assign:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        tid = str(oid)
        merged: list[dict[str, Any]] = []

        try:
            async for doc in self.logs.find({"transaction_id": tid}).sort("timestamp", 1):
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=doc.get("event_type") or "",
                        label=(doc.get("event_type") or "").replace("_", " ").title(),
                        timestamp=doc.get("timestamp"),
                        performed_by=doc.get("performed_by"),
                        metadata=doc.get("metadata"),
                        status=doc.get("status") or "success",
                    ),
                )
        except OperationFailure:
            cur = self.logs.find({"transaction_id": tid})
            tmp = [d async for d in cur]
            tmp.sort(key=lambda d: d.get("timestamp") or datetime.min.replace(tzinfo=timezone.utc))
            for doc in tmp:
                merged.append(
                    timeline_row(
                        source="governance",
                        event_type=doc.get("event_type") or "",
                        label=(doc.get("event_type") or "").replace("_", " ").title(),
                        timestamp=doc.get("timestamp"),
                        performed_by=doc.get("performed_by"),
                        metadata=doc.get("metadata"),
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
