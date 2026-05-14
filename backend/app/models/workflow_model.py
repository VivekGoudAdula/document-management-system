"""Workflow engine document builders and serializers (MongoDB)."""

from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

STAGE_ASSIGNED_ROLES = frozenset({"employee", "admin"})
INSTANCE_STATUSES = frozenset({"pending", "in_progress", "approved", "rejected", "cancelled", "completed"})
TASK_STATUSES = frozenset({"pending", "approved", "rejected", "completed", "cancelled"})
TASK_PRIORITIES = frozenset({"low", "normal", "high", "urgent"})


def normalize_stages(stages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i, s in enumerate(stages, start=1):
        name = (s.get("stage_name") or "").strip()
        role = (s.get("assigned_role") or "employee").strip().lower()
        if role not in STAGE_ASSIGNED_ROLES:
            role = "employee"
        if not name:
            continue
        assigned_uid: str | None = None
        raw = s.get("assigned_user_id")
        if raw is not None and str(raw).strip():
            try:
                assigned_uid = str(ObjectId(str(raw).strip()))
            except Exception:
                assigned_uid = None
        row: dict[str, Any] = {"stage_order": i, "stage_name": name, "assigned_role": role}
        if assigned_uid:
            row["assigned_user_id"] = assigned_uid
        out.append(row)
    return out


def build_workflow_template_doc(
    *,
    name: str,
    description: str,
    stages: list[dict[str, Any]],
    created_by: str,
    is_active: bool = True,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    norm = normalize_stages(stages)
    return {
        "name": name.strip(),
        "description": (description or "").strip(),
        "is_active": is_active,
        "stages": norm,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }


def serialize_workflow_template(doc: dict[str, Any]) -> dict[str, Any]:
    oid = doc.get("_id")
    return {
        "id": str(oid) if oid is not None else "",
        "name": doc.get("name") or "",
        "description": doc.get("description") or "",
        "is_active": bool(doc.get("is_active", True)),
        "stages": doc.get("stages") or [],
        "created_by": doc.get("created_by"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def build_workflow_instance_doc(
    *,
    workflow_template_id: ObjectId,
    transaction_id: str,
    current_stage: int,
    status: str,
    started_by: str,
    events: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    st = status if status in INSTANCE_STATUSES else "in_progress"
    return {
        "workflow_template_id": workflow_template_id,
        "transaction_id": transaction_id,
        "current_stage": int(current_stage),
        "status": st,
        "started_by": started_by,
        "started_at": now,
        "completed_at": None,
        "updated_at": now,
        "events": list(events or []),
    }


def serialize_workflow_instance(doc: dict[str, Any]) -> dict[str, Any]:
    tid = doc.get("workflow_template_id")
    return {
        "id": str(doc["_id"]) if doc.get("_id") is not None else "",
        "workflow_template_id": str(tid) if tid is not None else "",
        "transaction_id": doc.get("transaction_id") or "",
        "current_stage": int(doc.get("current_stage") or 1),
        "status": doc.get("status") or "pending",
        "started_by": doc.get("started_by"),
        "started_at": doc.get("started_at"),
        "completed_at": doc.get("completed_at"),
        "updated_at": doc.get("updated_at"),
        "events": doc.get("events") or [],
    }


def build_workflow_task_doc(
    *,
    workflow_instance_id: ObjectId,
    transaction_id: str,
    assigned_to: ObjectId,
    stage_order: int,
    stage_name: str,
    status: str = "pending",
    priority: str = "normal",
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    pr = priority if priority in TASK_PRIORITIES else "normal"
    st = status if status in TASK_STATUSES else "pending"
    return {
        "workflow_instance_id": workflow_instance_id,
        "transaction_id": transaction_id,
        "assigned_to": assigned_to,
        "stage_order": int(stage_order),
        "stage_name": stage_name.strip(),
        "status": st,
        "priority": pr,
        "comments": [],
        "action_taken": None,
        "created_at": now,
        "completed_at": None,
        "updated_at": now,
    }


def serialize_workflow_task(doc: dict[str, Any], *, assignee: dict[str, Any] | None = None) -> dict[str, Any]:
    ins = doc.get("workflow_instance_id")
    at = doc.get("assigned_to")
    out: dict[str, Any] = {
        "id": str(doc["_id"]) if doc.get("_id") is not None else "",
        "workflow_instance_id": str(ins) if ins is not None else "",
        "transaction_id": doc.get("transaction_id") or "",
        "assigned_to": str(at) if at is not None else "",
        "stage_order": int(doc.get("stage_order") or 0),
        "stage_name": doc.get("stage_name") or "",
        "status": doc.get("status") or "pending",
        "priority": doc.get("priority") or "normal",
        "comments": doc.get("comments") or [],
        "action_taken": doc.get("action_taken"),
        "created_at": doc.get("created_at"),
        "completed_at": doc.get("completed_at"),
        "updated_at": doc.get("updated_at"),
    }
    if assignee:
        out["assignee_name"] = (assignee.get("full_name") or "").strip() or "—"
        out["assignee_email"] = assignee.get("email") or ""
    return out


def build_notification_doc(*, user_id: str, message: str, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    return {
        "user_id": user_id,
        "message": message.strip(),
        "is_read": False,
        "created_at": now,
        "meta": meta or {},
    }
