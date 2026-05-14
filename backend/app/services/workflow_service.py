"""Enterprise workflow & approval engine (V1)."""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.user_model import normalize_role
from app.models.workflow_model import (
    build_notification_doc,
    build_workflow_instance_doc,
    build_workflow_task_doc,
    build_workflow_template_doc,
    serialize_workflow_instance,
    serialize_workflow_task,
    serialize_workflow_template,
)
from app.services.audit_logger import create_audit_log

logger = logging.getLogger(__name__)


def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value)
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {label}") from exc


def _dms_workflow_tid(document_id: ObjectId) -> str:
    return f"dms:{document_id}"


def _is_dms_workflow_tid(tid: str | None) -> bool:
    return isinstance(tid, str) and tid.startswith("dms:")


class WorkflowService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.templates = db["workflow_templates"]
        self.instances = db["workflow_instances"]
        self.tasks = db["workflow_tasks"]
        self.notifications = db["notifications"]
        self.users = db["users"]
        self.proc_tx = db["procurement_transactions"]
        self.proc_audit = db["procurement_audit_log"]
        self.dms_docs = db["documents"]

    async def _proc_audit(
        self,
        *,
        action: str,
        user_id: str,
        procurement_id: ObjectId,
        meta: dict[str, Any] | None = None,
    ) -> None:
        now = datetime.now(timezone.utc)
        await self.proc_audit.insert_one(
            {
                "action": action,
                "user_id": user_id,
                "procurement_transaction_id": procurement_id,
                "document_id": None,
                "timestamp": now,
                "meta": meta or {},
            }
        )

    async def _notify(self, user_id: str, message: str, meta: dict[str, Any] | None = None) -> None:
        doc = build_notification_doc(user_id=user_id, message=message, meta=meta)
        await self.notifications.insert_one(doc)

    async def _load_user(self, uid: ObjectId) -> dict | None:
        return await self.users.find_one({"_id": uid})

    async def _resolve_assignee(self, stage: dict[str, Any], txn: dict[str, Any]) -> ObjectId:
        uid_raw = stage.get("assigned_user_id")
        if uid_raw:
            try:
                oid = ObjectId(str(uid_raw).strip())
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid approver on workflow stage",
                ) from exc
            u = await self.users.find_one({"_id": oid, "is_active": True})
            if u is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Assigned approver does not exist or is inactive",
                )
            return u["_id"]

        role = (stage.get("assigned_role") or "employee").lower()
        if role == "admin":
            u = await self.users.find_one({"role": "admin", "is_active": True}, sort=[("_id", 1)])
            if u is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No active administrator found to assign this workflow stage",
                )
            return u["_id"]
        assign = list(txn.get("assigned_employee_ids") or [])
        if assign:
            return assign[0]
        cb = txn.get("created_by")
        if cb is not None:
            return cb if isinstance(cb, ObjectId) else ObjectId(str(cb))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No employee assignee available for this procurement transaction",
        )

    async def _push_event(self, instance_id: ObjectId, event: dict[str, Any]) -> None:
        now = datetime.now(timezone.utc)
        event = {**event, "at": now}
        await self.instances.update_one(
            {"_id": instance_id},
            {"$push": {"events": event}, "$set": {"updated_at": now}},
        )

    async def create_template(self, payload: dict[str, Any], *, actor_id: str) -> dict[str, Any]:
        raw = dict(payload)
        activate = bool(raw.pop("activate_for_procurement", True))
        stages_raw = raw.get("stages") or []
        stages_in = [s.model_dump() if hasattr(s, "model_dump") else s for s in stages_raw]
        doc = build_workflow_template_doc(
            name=raw["name"],
            description=raw.get("description") or "",
            stages=stages_in,
            created_by=actor_id,
            is_active=True,
        )
        if not doc["stages"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one valid stage is required")
        for st in doc["stages"]:
            su = st.get("assigned_user_id")
            if not su:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Each stage must have an assigned approver (stage: {st.get('stage_name') or '?'})",
                )
            try:
                aoid = ObjectId(str(su).strip())
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid approver user id",
                ) from exc
            u = await self.users.find_one({"_id": aoid, "is_active": True})
            if u is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Approver not found or inactive for stage: {st.get('stage_name')}",
                )
            nr = normalize_role(u.get("role"))
            if nr not in ("employee", "admin"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Approver must be an employee or administrator ({st.get('stage_name')})",
                )
        ins = await self.templates.insert_one(doc)
        created_id = ins.inserted_id
        now = datetime.now(timezone.utc)
        if activate:
            await self.templates.update_many(
                {"_id": {"$ne": created_id}},
                {"$set": {"is_active": False, "updated_at": now}},
            )
            await self.templates.update_one(
                {"_id": created_id},
                {"$set": {"is_active": True, "updated_at": now}},
            )
        else:
            await self.templates.update_one(
                {"_id": created_id},
                {"$set": {"is_active": False, "updated_at": now}},
            )
        created = await self.templates.find_one({"_id": created_id})
        return serialize_workflow_template(created)

    async def activate_template_for_procurement(self, template_id: str, admin: dict) -> dict[str, Any]:
        if admin.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")
        tid = _oid(template_id, label="template_id")
        tpl = await self.templates.find_one({"_id": tid})
        if tpl is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow template not found")
        now = datetime.now(timezone.utc)
        await self.templates.update_many({}, {"$set": {"is_active": False, "updated_at": now}})
        await self.templates.update_one({"_id": tid}, {"$set": {"is_active": True, "updated_at": now}})
        fresh = await self.templates.find_one({"_id": tid})
        return serialize_workflow_template(fresh)

    async def list_approver_directory(self, *, company_id: str | None, admin: dict) -> dict[str, Any]:
        if admin.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")

        def row(u: dict) -> dict[str, Any]:
            cid = u.get("company_id")
            return {
                "id": str(u["_id"]),
                "full_name": (u.get("full_name") or "").strip(),
                "email": u.get("email") or "",
                "role": normalize_role(u.get("role")),
                "company_id": str(cid) if cid is not None else None,
            }

        emp_base: dict[str, Any] = {"is_active": True, "role": "employee"}
        adm_base: dict[str, Any] = {"is_active": True, "role": "admin"}
        if company_id and str(company_id).strip():
            cid = _oid(company_id.strip(), label="company_id")
            emp_match: dict[str, Any] = {"$and": [emp_base, {"company_id": cid}]}
            adm_match: dict[str, Any] = {"$and": [adm_base, {"company_id": cid}]}
        else:
            emp_match = emp_base
            adm_match = adm_base

        # Cosmos DB: sort on unindexed paths returns 400 "order-by item is excluded".
        employees: list[dict[str, Any]] = []
        async for u in self.users.find(emp_match).limit(500):
            employees.append(row(u))
        employees.sort(key=lambda r: (r.get("full_name") or "").lower())

        administrators: list[dict[str, Any]] = []
        async for u in self.users.find(adm_match).limit(100):
            administrators.append(row(u))
        administrators.sort(key=lambda r: (r.get("full_name") or "").lower())
        return {"employees": employees, "administrators": administrators}

    async def list_templates(self, *, active_only: bool = False) -> list[dict[str, Any]]:
        q: dict[str, Any] = {}
        if active_only:
            q["is_active"] = True
        cur = self.templates.find(q).sort("created_at", -1)
        out: list[dict[str, Any]] = []
        async for d in cur:
            row = serialize_workflow_template(d)
            stages_out: list[dict[str, Any]] = []
            for st in row.get("stages") or []:
                s2 = dict(st)
                uid = s2.get("assigned_user_id")
                if uid:
                    try:
                        u = await self._load_user(_oid(str(uid), label="assigned_user_id"))
                        s2["assignee_name"] = ((u or {}).get("full_name") or "").strip() or "—"
                    except HTTPException:
                        s2["assignee_name"] = ""
                else:
                    s2["assignee_name"] = ""
                stages_out.append(s2)
            row["stages"] = stages_out
            out.append(row)
        return out

    async def try_auto_start_for_transaction(self, transaction_oid: ObjectId, user: dict) -> None:
        tid = str(transaction_oid)
        txn = await self.proc_tx.find_one({"_id": transaction_oid})
        if txn is not None and txn.get("workflow_enabled") is False:
            return
        exists = await self.instances.find_one({"transaction_id": tid, "status": {"$nin": ["cancelled", "rejected"]}})
        if exists:
            return
        tpl = await self.templates.find_one({"is_active": True}, sort=[("updated_at", -1), ("created_at", -1)])
        if tpl is None:
            return
        try:
            await self._materialize_instance(tpl, transaction_oid, user)
        except HTTPException:
            raise
        except Exception:
            logger.exception("Workflow auto-start failed for transaction %s", tid)

    async def start_workflow(self, transaction_id: str, user: dict) -> dict[str, Any]:
        oid = _oid(transaction_id, label="transaction_id")
        tid = str(oid)
        exists = await self.instances.find_one({"transaction_id": tid, "status": {"$nin": ["cancelled", "rejected"]}})
        if exists:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workflow already active for this transaction")
        tpl = await self.templates.find_one({"is_active": True}, sort=[("updated_at", -1), ("created_at", -1)])
        if tpl is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active workflow template configured")
        txn = await self.proc_tx.find_one({"_id": oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Procurement transaction not found")
        if not self._can_access_procurement(txn, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
        return await self._materialize_instance(tpl, oid, user)

    def _can_access_procurement(self, txn: dict[str, Any], user: dict) -> bool:
        if user.get("role") == "admin":
            return True
        if user.get("role") != "employee":
            return False
        uid = _oid(user["id"], label="user id")
        assign = txn.get("assigned_employee_ids") or []
        if len(assign) == 0:
            return True
        return uid in assign

    async def _task_subject(self, task: dict[str, Any]) -> tuple[bool, ObjectId, dict[str, Any], str]:
        """Resolve workflow task binding: procurement ObjectId string, or dms:<documentId>."""
        tref = str(task.get("transaction_id") or "")
        if _is_dms_workflow_tid(tref):
            doid = _oid(tref[4:], label="document_id")
            doc = await self.dms_docs.find_one({"_id": doid})
            if doc is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
            ub = doc.get("uploaded_by")
            pseudo = {
                "assigned_employee_ids": [ub] if ub is not None else [],
                "created_by": ub,
            }
            return True, doid, pseudo, tref
        po = _oid(tref, label="transaction_id")
        txn = await self.proc_tx.find_one({"_id": po})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Procurement transaction not found")
        return False, po, txn, tref

    async def try_auto_start_for_dms_document(self, document_oid: ObjectId, user: dict, doc_type: dict[str, Any] | None) -> None:
        tid = _dms_workflow_tid(document_oid)
        exists = await self.instances.find_one({"transaction_id": tid, "status": {"$nin": ["cancelled", "rejected"]}})
        if exists:
            return
        tpl = None
        if doc_type and doc_type.get("workflow_template_id"):
            wt = doc_type.get("workflow_template_id")
            tpl = await self.templates.find_one({"_id": wt if isinstance(wt, ObjectId) else ObjectId(str(wt))})
        if tpl is None:
            tpl = await self.templates.find_one({"is_active": True}, sort=[("updated_at", -1), ("created_at", -1)])
        if tpl is None:
            return
        try:
            await self._materialize_instance_dms(tpl, document_oid, user, tid)
        except HTTPException:
            raise
        except Exception:
            logger.exception("Workflow auto-start failed for DMS document %s", tid)

    async def _materialize_instance_dms(
        self,
        tpl: dict[str, Any],
        document_oid: ObjectId,
        user: dict,
        workflow_tid: str,
    ) -> dict[str, Any]:
        stages: list[dict[str, Any]] = tpl.get("stages") or []
        if not stages:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Template has no stages")
        doc = await self.dms_docs.find_one({"_id": document_oid})
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        ub = doc.get("uploaded_by")
        txn = {
            "assigned_employee_ids": [ub] if ub is not None else [],
            "created_by": ub,
        }
        now = datetime.now(timezone.utc)
        inst_doc = build_workflow_instance_doc(
            workflow_template_id=tpl["_id"],
            transaction_id=workflow_tid,
            current_stage=1,
            status="in_progress",
            started_by=user["id"],
            events=[],
        )
        ins = await self.instances.insert_one(inst_doc)
        iid = ins.inserted_id

        await self._push_event(
            iid,
            {
                "user_id": user["id"],
                "action": "workflow_started",
                "stage": 1,
                "stage_name": stages[0].get("stage_name"),
                "comment": None,
            },
        )

        await self.dms_docs.update_one(
            {"_id": document_oid},
            {"$set": {"workflow_status": "under_review", "updated_at": now}},
        )

        assignee = await self._resolve_assignee(stages[0], txn)
        task_doc = build_workflow_task_doc(
            workflow_instance_id=iid,
            transaction_id=workflow_tid,
            assigned_to=assignee,
            stage_order=int(stages[0].get("stage_order") or 1),
            stage_name=stages[0].get("stage_name") or "Review",
        )
        tins = await self.tasks.insert_one(task_doc)
        doc_row = await self.dms_docs.find_one({"_id": document_oid})
        label = (doc_row or {}).get("title") or (doc_row or {}).get("original_name") or "Document"
        await self._notify(
            str(assignee),
            f"New approval task: {stages[0].get('stage_name')} — {label}",
            {"task_id": str(tins.inserted_id), "transaction_id": workflow_tid},
        )

        await create_audit_log(
            self.db,
            event_type="workflow_started",
            entity_type="workflow_instance",
            entity_id=str(iid),
            transaction_id=workflow_tid,
            user=user,
            metadata={"template_id": str(tpl["_id"]), "stage": stages[0].get("stage_name"), "dms_document": True},
        )

        inst = await self.instances.find_one({"_id": iid})
        return serialize_workflow_instance(inst)

    async def _materialize_instance(self, tpl: dict[str, Any], transaction_oid: ObjectId, user: dict) -> dict[str, Any]:
        stages: list[dict[str, Any]] = tpl.get("stages") or []
        if not stages:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Template has no stages")
        tid = str(transaction_oid)
        txn = await self.proc_tx.find_one({"_id": transaction_oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Procurement transaction not found")

        now = datetime.now(timezone.utc)
        inst_doc = build_workflow_instance_doc(
            workflow_template_id=tpl["_id"],
            transaction_id=tid,
            current_stage=1,
            status="in_progress",
            started_by=user["id"],
            events=[],
        )
        ins = await self.instances.insert_one(inst_doc)
        iid = ins.inserted_id

        await self._push_event(
            iid,
            {
                "user_id": user["id"],
                "action": "workflow_started",
                "stage": 1,
                "stage_name": stages[0].get("stage_name"),
                "comment": None,
            },
        )
        await self._proc_audit(
            action="workflow_started",
            user_id=user["id"],
            procurement_id=transaction_oid,
            meta={"workflow_instance_id": str(iid), "template_id": str(tpl["_id"])},
        )

        await self.proc_tx.update_one({"_id": transaction_oid}, {"$set": {"status": "under_review", "updated_at": now}})
        await self._proc_audit(
            action="procurement_status_update",
            user_id=user["id"],
            procurement_id=transaction_oid,
            meta={"status": "under_review", "source": "workflow"},
        )

        assignee = await self._resolve_assignee(stages[0], txn)
        task_doc = build_workflow_task_doc(
            workflow_instance_id=iid,
            transaction_id=tid,
            assigned_to=assignee,
            stage_order=int(stages[0].get("stage_order") or 1),
            stage_name=stages[0].get("stage_name") or "Review",
        )
        tins = await self.tasks.insert_one(task_doc)
        txn_row = await self.proc_tx.find_one({"_id": transaction_oid})
        await self._notify(
            str(assignee),
            f"New approval task: {stages[0].get('stage_name')} — procurement {txn_row.get('transaction_id') if txn_row else ''}",
            {"task_id": str(tins.inserted_id), "transaction_id": tid},
        )

        await create_audit_log(
            self.db,
            event_type="workflow_started",
            entity_type="workflow_instance",
            entity_id=str(iid),
            transaction_id=tid,
            user=user,
            metadata={"template_id": str(tpl["_id"]), "stage": stages[0].get("stage_name")},
        )

        inst = await self.instances.find_one({"_id": iid})
        return serialize_workflow_instance(inst)

    async def my_tasks(
        self,
        *,
        user: dict,
        status_filter: str | None,
        from_date: str | None,
        search: str | None,
    ) -> list[dict[str, Any]]:
        uid = _oid(user["id"], label="user id")
        clauses: list[dict[str, Any]] = []
        if user.get("role") != "admin":
            clauses.append({"assigned_to": uid})

        if status_filter and status_filter.strip():
            sf = status_filter.strip()
            if sf == "completed":
                clauses.append({"status": {"$in": ["approved", "completed"]}})
            else:
                clauses.append({"status": sf})
        else:
            clauses.append({"status": {"$in": ["pending", "rejected", "approved", "completed"]}})

        if from_date:
            try:
                y, m, d = from_date.strip().split("-")
                start = datetime(int(y), int(m), int(d), tzinfo=timezone.utc)
                clauses.append({"created_at": {"$gte": start}})
            except ValueError:
                pass

        match: dict[str, Any] = {"$and": clauses} if len(clauses) > 1 else clauses[0]

        if search and search.strip():
            rx = re.escape(search.strip())
            txn_ids = await self.proc_tx.distinct("_id", {"transaction_id": {"$regex": rx, "$options": "i"}})
            tid_strs = [str(x) for x in txn_ids]
            dms_keys: list[str] = []
            async for d in self.dms_docs.find(
                {"status": "active", "title": {"$regex": rx, "$options": "i"}},
                projection={"_id": 1},
            ).limit(80):
                dms_keys.append(_dms_workflow_tid(d["_id"]))
            async for d in self.dms_docs.find(
                {"status": "active", "original_name": {"$regex": rx, "$options": "i"}},
                projection={"_id": 1},
            ).limit(80):
                k = _dms_workflow_tid(d["_id"])
                if k not in dms_keys:
                    dms_keys.append(k)
            ors = [{"transaction_id": {"$in": tid_strs}}]
            if dms_keys:
                ors.append({"transaction_id": {"$in": dms_keys}})
            match = {"$and": [match, {"$or": ors}]}

        cur = self.tasks.find(match).sort("created_at", -1).limit(500)
        out: list[dict[str, Any]] = []
        async for t in cur:
            au = await self._load_user(t["assigned_to"])
            row = serialize_workflow_task(t, assignee=au or {})
            tref = str(t.get("transaction_id") or "")
            if _is_dms_workflow_tid(tref):
                doc = await self.dms_docs.find_one({"_id": _oid(tref[4:], label="document_id")})
                row["transaction_label"] = (doc or {}).get("title") or (doc or {}).get("original_name") or ""
                row["vendor_name"] = ""
            else:
                txn = await self.proc_tx.find_one({"_id": _oid(tref, label="transaction_id")})
                row["transaction_label"] = txn.get("transaction_id") if txn else ""
                row["vendor_name"] = txn.get("vendor_name") if txn else ""
            out.append(row)
        return out

    def _can_act_on_task(self, task: dict[str, Any], user: dict) -> bool:
        if user.get("role") == "admin":
            return True
        return str(task.get("assigned_to")) == user.get("id")

    async def approve_task(self, task_id: str, user: dict, comment: str, *, force: bool = False) -> dict[str, Any]:
        tid = _oid(task_id, label="task_id")
        task = await self.tasks.find_one({"_id": tid})
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        if task.get("status") != "pending":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Task is not pending")
        if not force and not self._can_act_on_task(task, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this task")
        if force and user.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")

        now = datetime.now(timezone.utc)
        cmt = (comment or "").strip()
        entry = {"user_id": user["id"], "text": cmt, "created_at": now}
        await self.tasks.update_one(
            {"_id": tid},
            {
                "$set": {
                    "status": "approved",
                    "action_taken": "force_approved" if force else "approved",
                    "completed_at": now,
                    "updated_at": now,
                },
                "$push": {"comments": entry},
            },
        )

        iid = task["workflow_instance_id"]
        inst = await self.instances.find_one({"_id": iid})
        if inst is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow instance not found")
        tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
        stages: list[dict[str, Any]] = tpl.get("stages") if tpl else []
        is_dms, sub_oid, txn_ctx, tid_str = await self._task_subject(task)
        current = int(inst.get("current_stage") or 1)

        await self._push_event(
            iid,
            {
                "user_id": user["id"],
                "action": "force_task_approved" if force else "task_approved",
                "stage": current,
                "stage_name": task.get("stage_name"),
                "comment": cmt or None,
            },
        )
        if not is_dms:
            await self._proc_audit(
                action="workflow_task_approved",
                user_id=user["id"],
                procurement_id=sub_oid,
                meta={"task_id": str(tid), "force": force, "comment": cmt},
            )
        evt_type = "workflow_approved" if current < len(stages) else "workflow_completed"
        await create_audit_log(
            self.db,
            event_type=evt_type,
            entity_type="workflow_task",
            entity_id=str(tid),
            transaction_id=tid_str,
            user=user,
            metadata={"stage": task.get("stage_name"), "force": force, "comment": cmt, "dms": is_dms},
        )

        if current >= len(stages):
            await self.instances.update_one(
                {"_id": iid},
                {"$set": {"status": "completed", "completed_at": now, "updated_at": now}},
            )
            if is_dms:
                await self.dms_docs.update_one(
                    {"_id": sub_oid},
                    {"$set": {"workflow_status": "approved", "updated_at": now}},
                )
            else:
                await self.proc_tx.update_one({"_id": sub_oid}, {"$set": {"status": "approved", "updated_at": now}})
                await self._proc_audit(
                    action="procurement_status_update",
                    user_id=user["id"],
                    procurement_id=sub_oid,
                    meta={"status": "approved", "source": "workflow_completed"},
                )
            await self._push_event(
                iid,
                {"user_id": user["id"], "action": "workflow_completed", "stage": current, "stage_name": None, "comment": None},
            )
            return {"success": True, "workflow_completed": True, "procurement_status": "approved"}

        next_stage = current + 1
        stage_def = stages[next_stage - 1]
        txn = txn_ctx
        assignee = await self._resolve_assignee(stage_def, txn or {})
        ntask = build_workflow_task_doc(
            workflow_instance_id=iid,
            transaction_id=task["transaction_id"],
            assigned_to=assignee,
            stage_order=int(stage_def.get("stage_order") or next_stage),
            stage_name=stage_def.get("stage_name") or f"Stage {next_stage}",
        )
        nins = await self.tasks.insert_one(ntask)
        await self.instances.update_one(
            {"_id": iid},
            {"$set": {"current_stage": next_stage, "status": "in_progress", "updated_at": now}},
        )
        u = await self._load_user(assignee)
        if is_dms:
            doc_row = await self.dms_docs.find_one({"_id": sub_oid})
            label = (doc_row or {}).get("title") or (doc_row or {}).get("original_name") or "Document"
        else:
            txn_row = await self.proc_tx.find_one({"_id": sub_oid})
            label = txn_row.get("transaction_id") if txn_row else ""
        await self._notify(
            str(assignee),
            f"New approval task: {stage_def.get('stage_name')} — {label}",
            {"task_id": str(nins.inserted_id), "transaction_id": task["transaction_id"]},
        )
        return {"success": True, "workflow_completed": False, "next_task_id": str(nins.inserted_id)}

    async def append_task_comment(self, task_id: str, user: dict, comment: str) -> dict[str, Any]:
        if not (comment or "").strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Comment is required")
        tid = _oid(task_id, label="task_id")
        task = await self.tasks.find_one({"_id": tid})
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        if task.get("status") != "pending":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Comments are only allowed on pending tasks")
        if not self._can_act_on_task(task, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this task")
        now = datetime.now(timezone.utc)
        entry = {"user_id": user["id"], "text": comment.strip(), "created_at": now}
        await self.tasks.update_one({"_id": tid}, {"$push": {"comments": entry}, "$set": {"updated_at": now}})
        await self._push_event(
            task["workflow_instance_id"],
            {
                "user_id": user["id"],
                "action": "task_comment",
                "stage": task.get("stage_order"),
                "stage_name": task.get("stage_name"),
                "comment": comment.strip(),
            },
        )
        fresh = await self.tasks.find_one({"_id": tid})
        u = await self._load_user(fresh["assigned_to"])
        return serialize_workflow_task(fresh, assignee=u or {})

    async def reject_task(self, task_id: str, user: dict, comment: str) -> dict[str, Any]:
        if not (comment or "").strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Rejection comment is required")
        tid = _oid(task_id, label="task_id")
        task = await self.tasks.find_one({"_id": tid})
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        if task.get("status") != "pending":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Task is not pending")
        if not self._can_act_on_task(task, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this task")

        now = datetime.now(timezone.utc)
        cmt = comment.strip()
        entry = {"user_id": user["id"], "text": cmt, "created_at": now}
        await self.tasks.update_one(
            {"_id": tid},
            {
                "$set": {
                    "status": "rejected",
                    "action_taken": "rejected",
                    "completed_at": now,
                    "updated_at": now,
                },
                "$push": {"comments": entry},
            },
        )
        iid = task["workflow_instance_id"]
        is_dms, sub_oid, _txn_ctx, tid_str = await self._task_subject(task)
        current = int(task.get("stage_order") or 1)

        await self.instances.update_one(
            {"_id": iid},
            {"$set": {"status": "rejected", "completed_at": now, "updated_at": now}},
        )
        await self._push_event(
            iid,
            {"user_id": user["id"], "action": "task_rejected", "stage": current, "stage_name": task.get("stage_name"), "comment": cmt},
        )
        if is_dms:
            await self.dms_docs.update_one(
                {"_id": sub_oid},
                {"$set": {"workflow_status": "rejected", "updated_at": now}},
            )
        else:
            await self.proc_tx.update_one({"_id": sub_oid}, {"$set": {"status": "rejected", "updated_at": now}})
            await self._proc_audit(
                action="workflow_task_rejected",
                user_id=user["id"],
                procurement_id=sub_oid,
                meta={"task_id": str(tid), "comment": cmt},
            )
            await self._proc_audit(
                action="procurement_status_update",
                user_id=user["id"],
                procurement_id=sub_oid,
                meta={"status": "rejected", "source": "workflow"},
            )
        await create_audit_log(
            self.db,
            event_type="workflow_rejected",
            entity_type="workflow_task",
            entity_id=str(tid),
            transaction_id=tid_str,
            user=user,
            metadata={"stage": task.get("stage_name"), "comment": cmt, "dms": is_dms},
        )

        await self.tasks.update_many(
            {"workflow_instance_id": iid, "status": "pending"},
            {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
        )
        return {"success": True, "workflow_status": "rejected", "procurement_status": "rejected"}

    async def get_history(self, transaction_id: str, user: dict) -> dict[str, Any]:
        if _is_dms_workflow_tid(transaction_id):
            doc_oid = _oid(transaction_id[4:], label="document_id")
            doc = await self.dms_docs.find_one({"_id": doc_oid})
            if doc is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
            if user.get("role") != "admin":
                uc = user.get("company_id")
                if not uc or str(doc.get("company_id")) != str(uc):
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
            tid = transaction_id
        else:
            oid = _oid(transaction_id, label="transaction_id")
            txn = await self.proc_tx.find_one({"_id": oid})
            if txn is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
            if not self._can_access_procurement(txn, user):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
            tid = str(oid)
        inst = await self.instances.find_one({"transaction_id": tid}, sort=[("started_at", -1)])
        if inst is None:
            return {"success": True, "instance": None, "tasks": [], "events": [], "template": None}
        tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
        tasks: list[dict[str, Any]] = []
        async for t in self.tasks.find({"workflow_instance_id": inst["_id"]}).sort("created_at", 1):
            u = await self._load_user(t["assigned_to"])
            tasks.append(serialize_workflow_task(t, assignee=u or {}))
        return {
            "success": True,
            "instance": serialize_workflow_instance(inst),
            "tasks": tasks,
            "events": inst.get("events") or [],
            "template": serialize_workflow_template(tpl) if tpl else None,
        }

    async def workflow_summary_for_transactions(self, transaction_oids: list[ObjectId]) -> dict[str, dict[str, Any]]:
        if not transaction_oids:
            return {}
        tids = [str(x) for x in transaction_oids]
        out: dict[str, dict[str, Any]] = {}
        for tid in tids:
            inst = await self.instances.find_one(
                {"transaction_id": tid, "status": {"$nin": ["cancelled"]}},
                sort=[("started_at", -1)],
            )
            if inst is None:
                continue
            tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
            stgs = tpl.get("stages") if tpl else []
            stage_name = ""
            if stgs:
                idx = max(0, min(int(inst.get("current_stage") or 1), len(stgs)) - 1)
                if 0 <= idx < len(stgs):
                    stage_name = stgs[idx].get("stage_name") or ""
            st = inst.get("status") or ""
            if st == "completed":
                label = "Approved"
            elif st == "rejected":
                label = "Rejected"
            else:
                label = stage_name or "In progress"
            out[str(tid)] = {
                "workflow_instance_id": str(inst["_id"]),
                "workflow_status": st,
                "workflow_stage": label,
                "current_stage_order": int(inst.get("current_stage") or 1),
            }
        return out

    async def admin_monitor_summary(self) -> dict[str, Any]:
        active = await self.instances.count_documents({"status": {"$in": ["pending", "in_progress"]}})
        pending_tasks = await self.tasks.count_documents({"status": "pending"})
        rejected = await self.instances.count_documents({"status": "rejected"})
        completed = await self.instances.count_documents({"status": "completed"})
        start_today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        approved_today = await self.tasks.count_documents(
            {"status": "approved", "completed_at": {"$gte": start_today}},
        )
        return {
            "active_workflow_instances": active,
            "pending_approvals": pending_tasks,
            "rejected_workflows": rejected,
            "completed_workflows": completed,
            "approved_tasks_today": approved_today,
        }

    async def admin_list_instances(
        self,
        *,
        page: int,
        page_size: int,
        status: str | None,
        search: str | None,
    ) -> tuple[list[dict[str, Any]], int]:
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        skip = (page - 1) * page_size
        match: dict[str, Any] = {}
        if status and status.strip():
            match["status"] = status.strip()
        if search and search.strip():
            rx = {"$regex": search.strip(), "$options": "i"}
            txn_ids = await self.proc_tx.distinct("_id", {"transaction_id": rx})
            match["transaction_id"] = {"$in": [str(x) for x in txn_ids]}
        total = await self.instances.count_documents(match)
        cur = self.instances.find(match).sort("started_at", -1).skip(skip).limit(page_size)
        rows: list[dict[str, Any]] = []
        async for inst in cur:
            tref = str(inst.get("transaction_id") or "")
            if _is_dms_workflow_tid(tref):
                doc = await self.dms_docs.find_one({"_id": _oid(tref[4:], label="document_id")})
                proc = None
                txn_label = (doc or {}).get("title") or (doc or {}).get("original_name") or ""
                vendor = ""
                pstatus = (doc or {}).get("workflow_status") or ""
            else:
                proc = await self.proc_tx.find_one({"_id": _oid(tref, label="transaction_id")})
                txn_label = proc.get("transaction_id") if proc else ""
                vendor = proc.get("vendor_name") if proc else ""
                pstatus = proc.get("status") if proc else ""
            pending = await self.tasks.find_one(
                {"workflow_instance_id": inst["_id"], "status": "pending"},
                sort=[("created_at", -1)],
            )
            assignee_name = "—"
            assignee_id = ""
            if pending:
                assignee_id = str(pending.get("assigned_to"))
                u = await self._load_user(pending["assigned_to"])
                if u:
                    assignee_name = (u.get("full_name") or "").strip() or "—"
            starter = None
            if inst.get("started_by"):
                try:
                    starter = await self._load_user(_oid(str(inst["started_by"]), label="user"))
                except HTTPException:
                    starter = None
            tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
            stage_label = ""
            stgs = tpl.get("stages") if tpl else []
            if stgs:
                i = max(0, min(int(inst.get("current_stage") or 1), len(stgs)) - 1)
                stage_label = stgs[i].get("stage_name") or ""
            rows.append(
                {
                    "instance": serialize_workflow_instance(inst),
                    "transaction_id_label": txn_label,
                    "vendor_name": vendor,
                    "current_stage_name": stage_label,
                    "assigned_user_id": assignee_id,
                    "assigned_user_name": assignee_name,
                    "started_by_name": (starter.get("full_name") if starter else None) or "—",
                    "procurement_status": pstatus,
                    "last_activity": inst.get("updated_at") or inst.get("started_at"),
                }
            )
        return rows, total

    async def admin_reassign_task(self, task_id: str, new_assignee_id: str, admin: dict) -> dict[str, Any]:
        if admin.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")
        tid = _oid(task_id, label="task_id")
        new_u = _oid(new_assignee_id, label="assignee_user_id")
        task = await self.tasks.find_one({"_id": tid})
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        if task.get("status") != "pending":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only pending tasks can be reassigned")
        now = datetime.now(timezone.utc)
        await self.tasks.update_one(
            {"_id": tid},
            {
                "$set": {"assigned_to": new_u, "updated_at": now},
                "$push": {
                    "comments": {
                        "user_id": admin["id"],
                        "text": "[Reassigned by administrator]",
                        "created_at": now,
                    }
                },
            },
        )
        await self._push_event(
            task["workflow_instance_id"],
            {
                "user_id": admin["id"],
                "action": "task_reassigned",
                "stage": task.get("stage_order"),
                "stage_name": task.get("stage_name"),
                "comment": new_assignee_id,
            },
        )
        is_dms, sub_oid, _txn, tid_str = await self._task_subject(task)
        if not is_dms:
            await self._proc_audit(
                action="workflow_task_reassigned",
                user_id=admin["id"],
                procurement_id=sub_oid,
                meta={"task_id": str(tid), "new_assignee": new_assignee_id},
            )
        nu = await self._load_user(new_u)
        await self._notify(str(new_u), "You were assigned an approval task (reassigned by admin)", {"task_id": str(tid)})
        fresh = await self.tasks.find_one({"_id": tid})
        return serialize_workflow_task(fresh, assignee=nu or {})

    async def admin_force_approve(self, task_id: str, admin: dict, comment: str) -> dict[str, Any]:
        return await self.approve_task(task_id, admin, comment, force=True)

    async def admin_cancel_instance(self, instance_id: str, admin: dict) -> dict[str, Any]:
        if admin.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")
        iid = _oid(instance_id, label="instance_id")
        inst = await self.instances.find_one({"_id": iid})
        if inst is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Instance not found")
        if inst.get("status") in ("completed", "cancelled", "rejected"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workflow already terminal")
        now = datetime.now(timezone.utc)
        await self.instances.update_one({"_id": iid}, {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}})
        await self.tasks.update_many(
            {"workflow_instance_id": iid, "status": "pending"},
            {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
        )
        tref = str(inst.get("transaction_id") or "")
        if _is_dms_workflow_tid(tref):
            doc_oid = _oid(tref[4:], label="document_id")
            await self.dms_docs.update_one(
                {"_id": doc_oid},
                {"$set": {"workflow_status": "none", "updated_at": now}},
            )
            audit_tid = tref
        else:
            proc_oid = _oid(tref, label="transaction_id")
            await self.proc_tx.update_one({"_id": proc_oid}, {"$set": {"status": "pending", "updated_at": now}})
            await self._proc_audit(
                action="workflow_cancelled",
                user_id=admin["id"],
                procurement_id=proc_oid,
                meta={"workflow_instance_id": str(iid)},
            )
            await self._proc_audit(
                action="procurement_status_update",
                user_id=admin["id"],
                procurement_id=proc_oid,
                meta={"status": "pending", "source": "workflow_cancelled"},
            )
            audit_tid = str(proc_oid)
        await self._push_event(iid, {"user_id": admin["id"], "action": "workflow_cancelled", "comment": None})
        await create_audit_log(
            self.db,
            event_type="status_changed",
            entity_type="workflow_instance",
            entity_id=str(iid),
            transaction_id=audit_tid,
            user=admin,
            metadata={"workflow_action": "cancelled"},
        )
        return {"success": True}

    async def count_pending_tasks_for_user(self, user_id: str) -> int:
        try:
            uid = _oid(user_id, label="user id")
        except HTTPException:
            return 0
        return await self.tasks.count_documents({"assigned_to": uid, "status": "pending"})

    async def workflow_analytics_metrics(self) -> dict[str, Any]:
        start_today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        approvals_today = await self.tasks.count_documents(
            {"status": "approved", "completed_at": {"$gte": start_today}},
        )
        total_tasks = max(1, await self.tasks.count_documents({}))
        rejected_tasks = await self.tasks.count_documents({"status": "rejected"})
        rejection_rate = round(100.0 * rejected_tasks / total_tasks, 2)
        completed_inst = await self.instances.count_documents({"status": "completed"})
        total_inst = max(1, await self.instances.count_documents({}))
        completion_rate = round(100.0 * completed_inst / total_inst, 2)
        return {
            "approvals_today": approvals_today,
            "rejection_rate_percent": rejection_rate,
            "workflow_completion_rate_percent": completion_rate,
        }
