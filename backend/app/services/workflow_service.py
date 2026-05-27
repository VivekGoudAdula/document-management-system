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
from app.core.tenancy import apply_company_scope, user_company_oid, user_role
from app.models.user_model import EnterpriseRole
from app.models.workflow_model import (
    APPROVER_ROLES,
    build_dms_workflow_template_doc,
    build_notification_doc,
    build_workflow_instance_doc,
    build_workflow_task_doc,
    build_workflow_template_doc,
    serialize_workflow_instance,
    serialize_workflow_task,
    serialize_workflow_template,
    template_stages,
)
from app.core.audit_constants import dms_workflow_transaction_id
from app.services.audit_logger import create_audit_log
from app.services.audit_service import AuditService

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


_EPOCH = datetime.min.replace(tzinfo=timezone.utc)


def _dt_sort_key(doc: dict[str, Any], field: str) -> datetime:
    v = doc.get(field)
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)
    return _EPOCH


async def _fetch_sorted(
    collection: Any,
    match: dict[str, Any],
    *,
    sort_field: str,
    descending: bool = True,
    limit: int = 500,
    skip: int = 0,
) -> list[dict[str, Any]]:
    """Load documents and sort in-process (Azure Cosmos DB for MongoDB often excludes datetime from indexes)."""
    rows: list[dict[str, Any]] = []
    cap = min(limit + skip, 2000) if skip else min(limit, 2000)
    async for doc in collection.find(match).limit(cap):
        rows.append(doc)
    rows.sort(key=lambda d: _dt_sort_key(d, sort_field), reverse=descending)
    if skip:
        rows = rows[skip:]
    return rows[:limit]


async def _latest_one(
    collection: Any,
    match: dict[str, Any],
    *,
    sort_field: str = "created_at",
) -> dict[str, Any] | None:
    rows = await _fetch_sorted(collection, match, sort_field=sort_field, descending=True, limit=1)
    return rows[0] if rows else None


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
        self.departments = db["departments"]
        self.types = db["document_types"]

    def _template_stages(self, tpl: dict[str, Any]) -> list[dict[str, Any]]:
        return template_stages(tpl)

    async def _governance_workflow_log(
        self,
        *,
        is_dms: bool,
        legacy_event: str,
        document_event: str,
        user: dict,
        transaction_id: str,
        entity_id: str,
        metadata: dict[str, Any] | None = None,
        document_oid: ObjectId | None = None,
    ) -> None:
        meta = dict(metadata or {})
        if is_dms and document_oid is not None:
            doc_row = await self.dms_docs.find_one({"_id": document_oid})
            doc_id = str(document_oid)
            await AuditService.log_event(
                self.db,
                event_type=document_event,
                performed_by=user,
                company_id=(doc_row or {}).get("company_id"),
                department_id=(doc_row or {}).get("department_id"),
                document_id=doc_id,
                document_type_id=str((doc_row or {}).get("document_type_id") or ""),
                entity_type="workflow_instance",
                entity_id=entity_id,
                transaction_id=transaction_id or dms_workflow_transaction_id(doc_id),
                target_entity={
                    "entity_type": "document",
                    "entity_id": doc_id,
                    "entity_name": (doc_row or {}).get("title") or (doc_row or {}).get("original_name"),
                },
                metadata=meta,
            )
        else:
            await create_audit_log(
                self.db,
                event_type=legacy_event,
                entity_type="workflow_instance",
                entity_id=entity_id,
                transaction_id=transaction_id,
                user=user,
                metadata=meta,
            )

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
            detail="No approver configured for this workflow stage",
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

    async def list_approver_directory(
        self,
        *,
        company_id: str | None,
        department_id: str | None = None,
        admin: dict,
    ) -> dict[str, Any]:
        role = user_role(admin)
        if role not in (
            EnterpriseRole.SUPER_ADMIN.value,
            EnterpriseRole.COMPANY_ADMIN.value,
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")

        scoped_cid = user_company_oid(admin)
        if company_id and str(company_id).strip():
            scoped_cid = _oid(company_id.strip(), label="company_id")
        elif scoped_cid is None and role != EnterpriseRole.SUPER_ADMIN.value:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Company context required")

        match: dict[str, Any] = {"is_active": True}
        if scoped_cid:
            match["company_id"] = scoped_cid
        match["role"] = {
            "$in": [
                EnterpriseRole.EMPLOYEE.value,
                EnterpriseRole.DEPARTMENT_POC.value,
                EnterpriseRole.COMPANY_ADMIN.value,
            ]
        }

        dept_oid: ObjectId | None = None
        if department_id and str(department_id).strip():
            dept_oid = _oid(str(department_id).strip(), label="department_id")
            if scoped_cid:
                dept_row = await self.departments.find_one({"_id": dept_oid, "company_id": scoped_cid})
                if dept_row is None:
                    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found")
            match["department_id"] = dept_oid

        dept_names: dict[str, str] = {}
        if scoped_cid:
            dept_q: dict[str, Any] = {"company_id": scoped_cid}
            if dept_oid is not None:
                dept_q["_id"] = dept_oid
            async for d in self.departments.find(dept_q):
                dept_names[str(d["_id"])] = d.get("name") or "Department"

        groups: dict[str, list[dict[str, Any]]] = {}
        async for u in self.users.find(match).limit(500):
            did = u.get("department_id")
            dept_key = str(did) if did is not None else "_unassigned"
            dept_label = dept_names.get(dept_key) or (u.get("department") or "").strip() or "Unassigned"
            nr = normalize_role(u.get("role"))
            entry = {
                "id": str(u["_id"]),
                "full_name": (u.get("full_name") or "").strip(),
                "email": u.get("email") or "",
                "role": nr,
                "department": dept_label,
                "department_id": str(did) if did is not None else None,
            }
            groups.setdefault(dept_label, []).append(entry)

        departments_out = []
        for label in sorted(groups.keys(), key=lambda x: x.lower()):
            users_sorted = sorted(groups[label], key=lambda r: (r.get("full_name") or "").lower())
            departments_out.append({"department": label, "users": users_sorted})

        flat: list[dict[str, Any]] = []
        for g in departments_out:
            flat.extend(g["users"])

        return {"departments": departments_out, "employees": flat, "administrators": []}

    async def create_dms_template(
        self,
        *,
        company_id: ObjectId,
        department_id: ObjectId,
        document_type_id: ObjectId | None,
        workflow_name: str,
        description: str,
        levels: list[dict[str, Any]],
        actor_id: str,
    ) -> dict[str, Any]:
        levels_in = [lv.model_dump() if hasattr(lv, "model_dump") else lv for lv in levels]
        doc = build_dms_workflow_template_doc(
            company_id=company_id,
            department_id=department_id,
            document_type_id=document_type_id,
            workflow_name=workflow_name,
            description=description,
            levels=levels_in,
            created_by=actor_id,
            is_active=True,
        )
        if not doc.get("levels"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one approval level is required")
        for lv in doc["levels"]:
            aoid = _oid(str(lv["approver_user_id"]), label="approver_user_id")
            u = await self.users.find_one({"_id": aoid, "is_active": True, "company_id": company_id})
            if u is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Approver not found in company for stage: {lv.get('stage_name')}",
                )
            nr = normalize_role(u.get("role"))
            if nr not in APPROVER_ROLES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid approver role for stage: {lv.get('stage_name')}",
                )
        ins = await self.templates.insert_one(doc)
        created = await self.templates.find_one({"_id": ins.inserted_id})
        return serialize_workflow_template(created)

    async def list_templates(
        self,
        *,
        active_only: bool = False,
        company_id: str | None = None,
        user: dict | None = None,
        document_type_only: bool = False,
    ) -> list[dict[str, Any]]:
        q: dict[str, Any] = {}
        if active_only:
            q["is_active"] = True
        if document_type_only:
            q["template_kind"] = "document_type"
        if user is not None:
            q = apply_company_scope(user, q)
        elif company_id and str(company_id).strip():
            q["company_id"] = _oid(company_id.strip(), label="company_id")
        docs = await _fetch_sorted(self.templates, q, sort_field="created_at", descending=True, limit=500)
        out: list[dict[str, Any]] = []
        for d in docs:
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
        tpl = await _latest_one(self.templates, {"is_active": True}, sort_field="updated_at")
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
        tpl = await _latest_one(self.templates, {"is_active": True}, sort_field="updated_at")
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

    async def _workflow_template_for_document_type(self, doc_type: dict[str, Any]) -> dict[str, Any] | None:
        wt = doc_type.get("workflow_template_id")
        if wt:
            tpl = await self.templates.find_one({"_id": wt if isinstance(wt, ObjectId) else ObjectId(str(wt))})
            if tpl is not None and tpl.get("is_active", True):
                return tpl
        type_oid = doc_type.get("_id")
        if type_oid is None:
            return None
        return await _latest_one(
            self.templates,
            {
                "document_type_id": type_oid if isinstance(type_oid, ObjectId) else ObjectId(str(type_oid)),
                "template_kind": "document_type",
                "is_active": True,
            },
            sort_field="created_at",
        )

    async def try_auto_start_for_dms_document(self, document_oid: ObjectId, user: dict, doc_type: dict[str, Any] | None) -> None:
        if doc_type is None:
            return
        if not doc_type.get("workflow_required"):
            return
        tid = _dms_workflow_tid(document_oid)
        exists = await self.instances.find_one({"transaction_id": tid, "status": {"$nin": ["cancelled", "rejected"]}})
        if exists:
            return
        tpl = await self._workflow_template_for_document_type(doc_type)
        if tpl is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This document type requires approval but has no active workflow template. Re-save the document type workflow in admin.",
            )
        await self._materialize_instance_dms(tpl, document_oid, user, tid)
        if not doc_type.get("workflow_template_id"):
            await self.types.update_one(
                {"_id": doc_type["_id"]},
                {"$set": {"workflow_template_id": tpl["_id"], "workflow_required": True}},
            )

    async def restart_workflow_for_dms_document(
        self,
        document_oid: ObjectId,
        user: dict,
        doc_type: dict[str, Any] | None,
    ) -> None:
        """Cancel active workflow for document and start fresh (new file version uploaded)."""
        if doc_type is None or not doc_type.get("workflow_required"):
            return
        tid = _dms_workflow_tid(document_oid)
        now = datetime.now(timezone.utc)
        active = await self.instances.find(
            {"transaction_id": tid, "status": {"$nin": ["cancelled", "rejected", "completed"]}},
        ).to_list(length=20)
        for inst in active:
            iid = inst["_id"]
            await self.instances.update_one(
                {"_id": iid},
                {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
            )
            await self.tasks.update_many(
                {"workflow_instance_id": iid, "status": "pending"},
                {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
            )
        tpl = await self._workflow_template_for_document_type(doc_type)
        if tpl is None:
            logger.warning("Cannot restart workflow: no template for document type %s", doc_type.get("_id"))
            return
        await self._materialize_instance_dms(tpl, document_oid, user, tid)

    async def _materialize_instance_dms(
        self,
        tpl: dict[str, Any],
        document_oid: ObjectId,
        user: dict,
        workflow_tid: str,
    ) -> dict[str, Any]:
        stages: list[dict[str, Any]] = self._template_stages(tpl)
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
            status="pending",
            started_by=user["id"],
            events=[],
            document_id=document_oid,
            company_id=doc.get("company_id"),
            department_id=doc.get("department_id"),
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
            {"$set": {"workflow_status": "pending_approval", "updated_at": now}},
        )

        assignee = await self._resolve_assignee(stages[0], txn)
        task_doc = build_workflow_task_doc(
            workflow_instance_id=iid,
            transaction_id=workflow_tid,
            assigned_to=assignee,
            stage_order=int(stages[0].get("stage_order") or 1),
            stage_name=stages[0].get("stage_name") or "Review",
            document_id=document_oid,
            level_order=int(stages[0].get("stage_order") or 1),
        )
        tins = await self.tasks.insert_one(task_doc)
        doc_row = await self.dms_docs.find_one({"_id": document_oid})
        label = (doc_row or {}).get("title") or (doc_row or {}).get("original_name") or "Document"
        await self._notify(
            str(assignee),
            f"New approval task: {stages[0].get('stage_name')} — {label}",
            {"task_id": str(tins.inserted_id), "transaction_id": workflow_tid},
        )

        await self._governance_workflow_log(
            is_dms=True,
            legacy_event="workflow_started",
            document_event="document_workflow_started",
            user=user,
            transaction_id=workflow_tid,
            entity_id=str(iid),
            document_oid=document_oid,
            metadata={"template_id": str(tpl["_id"]), "stage": stages[0].get("stage_name"), "workflow_stage": stages[0].get("stage_name")},
        )

        inst = await self.instances.find_one({"_id": iid})
        return serialize_workflow_instance(inst)

    async def _materialize_instance(self, tpl: dict[str, Any], transaction_oid: ObjectId, user: dict) -> dict[str, Any]:
        stages: list[dict[str, Any]] = self._template_stages(tpl)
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
        if user_role(user) not in (
            EnterpriseRole.SUPER_ADMIN.value,
            EnterpriseRole.COMPANY_ADMIN.value,
        ):
            clauses.append({"assigned_to": uid})

        if status_filter and status_filter.strip():
            sf = status_filter.strip()
            if sf == "completed":
                clauses.append({"status": {"$in": ["approved", "completed"]}})
            else:
                clauses.append({"status": sf})
        else:
            # Default queue: only pending items the user must act on now.
            clauses.append({"status": "pending"})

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

        task_rows = await _fetch_sorted(self.tasks, match, sort_field="created_at", descending=True, limit=500)
        inst_cache: dict[ObjectId, dict[str, Any] | None] = {}
        out: list[dict[str, Any]] = []
        for t in task_rows:
            iid = t["workflow_instance_id"]
            if iid not in inst_cache:
                inst_cache[iid] = await self.instances.find_one({"_id": iid})
            inst = inst_cache[iid]
            if t.get("status") == "pending" and not self._is_active_stage_pending(t, inst):
                continue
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
        """Only the user assigned to this stage may approve or reject (admins use force-approve)."""
        uid = user.get("id")
        at = task.get("assigned_to")
        if at is None or uid is None:
            return False
        return str(at) == str(uid)

    def _is_active_stage_pending(self, task: dict[str, Any], inst: dict[str, Any] | None) -> bool:
        """Pending task is actionable only when it matches the workflow's current stage."""
        if task.get("status") != "pending":
            return False
        if inst is None:
            return False
        if (inst.get("status") or "") not in ("pending", "in_progress"):
            return False
        return int(task.get("stage_order") or 0) == int(inst.get("current_stage") or 0)

    async def _require_actionable_task(self, task: dict[str, Any], user: dict, *, force: bool = False) -> dict[str, Any]:
        if task.get("status") != "pending":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Task is not pending")
        inst = await self.instances.find_one({"_id": task["workflow_instance_id"]})
        if inst is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow instance not found")
        if not force and not self._can_act_on_task(task, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this task")
        if not force and not self._is_active_stage_pending(task, inst):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This approval is not active yet. Wait until earlier stages are completed.",
            )
        return inst

    async def approve_task(self, task_id: str, user: dict, comment: str, *, force: bool = False) -> dict[str, Any]:
        tid = _oid(task_id, label="task_id")
        task = await self.tasks.find_one({"_id": tid})
        if task is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        if force and user_role(user) not in (
            EnterpriseRole.SUPER_ADMIN.value,
            EnterpriseRole.COMPANY_ADMIN.value,
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")
        inst = await self._require_actionable_task(task, user, force=force)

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
        tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
        stages: list[dict[str, Any]] = self._template_stages(tpl) if tpl else []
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
        legacy_evt = "workflow_approved" if current < len(stages) else "workflow_completed"
        doc_evt = "document_workflow_approved" if current < len(stages) else "document_workflow_completed"
        await self._governance_workflow_log(
            is_dms=is_dms,
            legacy_event=legacy_evt,
            document_event=doc_evt,
            user=user,
            transaction_id=tid_str,
            entity_id=str(tid),
            document_oid=sub_oid if is_dms else None,
            metadata={
                "stage": task.get("stage_name"),
                "workflow_stage": task.get("stage_name"),
                "force": force,
                "comment": cmt,
                "approver": user.get("full_name") or user.get("email"),
            },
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

        await self.tasks.update_many(
            {"workflow_instance_id": iid, "status": "pending", "_id": {"$ne": tid}},
            {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
        )

        next_stage = current + 1
        stage_def = stages[next_stage - 1]
        txn = txn_ctx
        assignee = await self._resolve_assignee(stage_def, txn or {})
        doc_oid = sub_oid if is_dms else None
        ntask = build_workflow_task_doc(
            workflow_instance_id=iid,
            transaction_id=task["transaction_id"],
            assigned_to=assignee,
            stage_order=int(stage_def.get("stage_order") or next_stage),
            stage_name=stage_def.get("stage_name") or f"Stage {next_stage}",
            document_id=doc_oid,
            level_order=int(stage_def.get("stage_order") or next_stage),
        )
        nins = await self.tasks.insert_one(ntask)
        await self.instances.update_one(
            {"_id": iid},
            {"$set": {"current_stage": next_stage, "status": "in_progress", "updated_at": now}},
        )
        if is_dms:
            await self.dms_docs.update_one(
                {"_id": sub_oid},
                {"$set": {"workflow_status": "under_review", "updated_at": now}},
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
        await self._require_actionable_task(task, user)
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
        inst = await self._require_actionable_task(task, user)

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
        is_dms, sub_oid, txn_ctx, tid_str = await self._task_subject(task)
        current = int(inst.get("current_stage") or task.get("stage_order") or 1)
        tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
        stages: list[dict[str, Any]] = self._template_stages(tpl) if tpl else []

        await self._push_event(
            iid,
            {"user_id": user["id"], "action": "task_rejected", "stage": current, "stage_name": task.get("stage_name"), "comment": cmt},
        )

        # Later stage: send back to previous approver for re-review.
        if current > 1 and stages and current - 1 <= len(stages):
            prev_stage = current - 1
            stage_def = stages[prev_stage - 1]
            assignee = await self._resolve_assignee(stage_def, txn_ctx or {})
            await self.tasks.update_many(
                {"workflow_instance_id": iid, "status": "pending", "_id": {"$ne": tid}},
                {"$set": {"status": "cancelled", "completed_at": now, "updated_at": now}},
            )
            doc_oid = sub_oid if is_dms else None
            rtn = build_workflow_task_doc(
                workflow_instance_id=iid,
                transaction_id=task["transaction_id"],
                assigned_to=assignee,
                stage_order=int(stage_def.get("stage_order") or prev_stage),
                stage_name=stage_def.get("stage_name") or f"Stage {prev_stage}",
                document_id=doc_oid,
                level_order=int(stage_def.get("stage_order") or prev_stage),
            )
            rins = await self.tasks.insert_one(rtn)
            await self.instances.update_one(
                {"_id": iid},
                {"$set": {"current_stage": prev_stage, "status": "in_progress", "updated_at": now}},
            )
            if is_dms:
                await self.dms_docs.update_one(
                    {"_id": sub_oid},
                    {"$set": {"workflow_status": "returned", "updated_at": now}},
                )
            else:
                await self.proc_tx.update_one({"_id": sub_oid}, {"$set": {"status": "under_review", "updated_at": now}})
            label = ""
            if is_dms:
                doc_row = await self.dms_docs.find_one({"_id": sub_oid})
                label = (doc_row or {}).get("title") or (doc_row or {}).get("original_name") or "Document"
            await self._notify(
                str(assignee),
                f"Returned for review ({stage_def.get('stage_name')}): {label}. Reason: {cmt}",
                {"task_id": str(rins.inserted_id), "transaction_id": tid_str},
            )
            await self._governance_workflow_log(
                is_dms=is_dms,
                legacy_event="workflow_returned",
                document_event="document_workflow_rejected",
                user=user,
                transaction_id=tid_str,
                entity_id=str(tid),
                document_oid=sub_oid if is_dms else None,
                metadata={"returned_to_stage": prev_stage, "comment": cmt, "workflow_stage": task.get("stage_name")},
            )
            return {"success": True, "workflow_status": "returned", "returned_to_stage": prev_stage}

        # First stage reject: end workflow and notify uploader.
        await self.instances.update_one(
            {"_id": iid},
            {"$set": {"status": "rejected", "completed_at": now, "updated_at": now}},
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
        await self._governance_workflow_log(
            is_dms=is_dms,
            legacy_event="workflow_rejected",
            document_event="document_workflow_rejected",
            user=user,
            transaction_id=tid_str,
            entity_id=str(tid),
            document_oid=sub_oid if is_dms else None,
            metadata={"stage": task.get("stage_name"), "workflow_stage": task.get("stage_name"), "comment": cmt},
        )
        if is_dms:
            doc_row = await self.dms_docs.find_one({"_id": sub_oid})
            uploader = (doc_row or {}).get("uploaded_by")
            label = (doc_row or {}).get("title") or (doc_row or {}).get("original_name") or "Document"
            if uploader:
                await self._notify(
                    str(uploader),
                    f"Document rejected at {task.get('stage_name')}: {label}. Reason: {cmt}",
                    {"task_id": str(tid), "transaction_id": tid_str},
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
        inst = await _latest_one(self.instances, {"transaction_id": tid}, sort_field="started_at")
        if inst is None:
            return {"success": True, "instance": None, "tasks": [], "events": [], "template": None}
        tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
        tasks: list[dict[str, Any]] = []
        for t in await _fetch_sorted(
            self.tasks,
            {"workflow_instance_id": inst["_id"]},
            sort_field="created_at",
            descending=False,
            limit=200,
        ):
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
            inst = await _latest_one(
                self.instances,
                {"transaction_id": tid, "status": {"$nin": ["cancelled"]}},
                sort_field="started_at",
            )
            if inst is None:
                continue
            tpl = await self.templates.find_one({"_id": inst["workflow_template_id"]})
            stgs = self._template_stages(tpl) if tpl else []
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
        inst_page = await _fetch_sorted(
            self.instances,
            match,
            sort_field="started_at",
            descending=True,
            limit=page_size,
            skip=skip,
        )
        rows: list[dict[str, Any]] = []
        for inst in inst_page:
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
            pending = await _latest_one(
                self.tasks,
                {"workflow_instance_id": inst["_id"], "status": "pending"},
                sort_field="created_at",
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
            stgs = self._template_stages(tpl) if tpl else []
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
