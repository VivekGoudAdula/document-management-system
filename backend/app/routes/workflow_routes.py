"""Workflow & approval engine HTTP API."""

from fastapi import APIRouter, Depends, Query, status

from app.core.database import get_database
from app.core.dependencies import get_current_user, require_company_admin_or_super, require_operational_user
from app.models.user_model import serialize_user
from app.schemas.workflow_schema import (
    DmsWorkflowTemplateCreateRequest,
    TaskActionBody,
    WorkflowReassignBody,
    WorkflowTemplateCreateRequest,
)
from app.services.workflow_service import WorkflowService

router = APIRouter(prefix="/api/workflows", tags=["Workflows"])


def _svc() -> WorkflowService:
    return WorkflowService(get_database())


@router.get("/approver-directory", summary="Employees and admins eligible as stage approvers (admin)")
async def approver_directory(
    company_id: str | None = Query(None, description="Filter by organization; omit for all users"),
    department_id: str | None = Query(None, description="Restrict to users in this department"),
    current_user: dict = Depends(require_company_admin_or_super),
):
    admin = serialize_user(current_user)
    data = await _svc().list_approver_directory(
        company_id=company_id,
        department_id=department_id,
        admin=admin,
    )
    return {"success": True, **data}


@router.post("/templates", status_code=status.HTTP_201_CREATED, summary="Create workflow template (admin)")
async def create_template(
    payload: WorkflowTemplateCreateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    data = await _svc().create_template(payload.model_dump(), actor_id=user["id"])
    return {"success": True, "template": data}


@router.get("/templates", summary="List workflow templates")
async def list_templates(
    active_only: bool = Query(False),
    document_type_only: bool = Query(False, description="Only document-type-bound templates"),
    company_id: str | None = Query(None),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items = await _svc().list_templates(
        active_only=active_only,
        company_id=company_id,
        user=user,
        document_type_only=document_type_only,
    )
    return {"success": True, "items": items}


@router.post("/templates/dms", status_code=status.HTTP_201_CREATED, summary="Create document-type workflow template")
async def create_dms_workflow_template(
    payload: DmsWorkflowTemplateCreateRequest,
    current_user: dict = Depends(require_company_admin_or_super),
):
    user = serialize_user(current_user)
    from bson import ObjectId

    cid = payload.company_id
    if cid:
        company_oid = ObjectId(cid)
    else:
        from app.core.tenancy import user_company_oid

        company_oid = user_company_oid(current_user)
        if company_oid is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=400, detail="Company is required")
    data = await _svc().create_dms_template(
        company_id=company_oid,
        department_id=ObjectId(payload.department_id),
        document_type_id=ObjectId(payload.document_type_id) if payload.document_type_id else None,
        workflow_name=payload.workflow_name,
        description=payload.description,
        levels=[lv.model_dump() for lv in payload.levels],
        actor_id=user["id"],
    )
    return {"success": True, "template": data}


@router.post("/templates/{template_id}/activate", summary="Set template as the active procurement workflow (admin)")
async def activate_workflow_template(
    template_id: str,
    current_user: dict = Depends(require_company_admin_or_super),
):
    admin = serialize_user(current_user)
    data = await _svc().activate_template_for_procurement(template_id, admin)
    return {"success": True, "template": data}


@router.post("/start/{transaction_id}", summary="Start workflow for procurement transaction")
async def start_workflow(transaction_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    inst = await _svc().start_workflow(transaction_id, user)
    return {"success": True, "instance": inst}


@router.get("/my-tasks", summary="Current user's workflow tasks")
async def my_tasks(
    status_filter: str | None = Query(None, alias="status"),
    from_date: str | None = Query(None, description="YYYY-MM-DD"),
    search: str | None = Query(None, description="Match public transaction id"),
    current_user: dict = Depends(require_operational_user),
):
    user = serialize_user(current_user)
    items = await _svc().my_tasks(user=user, status_filter=status_filter, from_date=from_date, search=search)
    return {"success": True, "items": items}


@router.post("/tasks/{task_id}/approve", summary="Approve pending task")
async def approve_task(task_id: str, body: TaskActionBody, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    result = await _svc().approve_task(task_id, user, body.comment or "")
    return {"success": True, **result}


@router.post("/tasks/{task_id}/reject", summary="Reject pending task")
async def reject_task(task_id: str, body: TaskActionBody, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    result = await _svc().reject_task(task_id, user, body.comment or "")
    return {"success": True, **result}


@router.post("/tasks/{task_id}/comment", summary="Add comment to pending task")
async def comment_task(task_id: str, body: TaskActionBody, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    task = await _svc().append_task_comment(task_id, user, body.comment or "")
    return {"success": True, "task": task}


@router.get("/history/{transaction_id}", summary="Workflow history for a transaction")
async def workflow_history(transaction_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    data = await _svc().get_history(transaction_id, user)
    return data


@router.get("/admin/summary", summary="Admin workflow dashboard counters")
async def admin_summary(_: dict = Depends(require_company_admin_or_super)):
    data = await _svc().admin_monitor_summary()
    return {"success": True, **data}


@router.get("/admin/instances", summary="Paginated workflow instances for monitoring")
async def admin_instances(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status: str | None = None,
    search: str | None = None,
    _: dict = Depends(require_company_admin_or_super),
):
    rows, total = await _svc().admin_list_instances(page=page, page_size=page_size, status=status, search=search)
    return {"success": True, "items": rows, "total": total, "page": page, "page_size": page_size}


@router.post("/admin/tasks/{task_id}/reassign", summary="Reassign pending task")
async def admin_reassign(
    task_id: str,
    body: WorkflowReassignBody,
    current_user: dict = Depends(require_company_admin_or_super),
):
    admin = serialize_user(current_user)
    task = await _svc().admin_reassign_task(task_id, body.assignee_user_id, admin)
    return {"success": True, "task": task}


@router.post("/admin/tasks/{task_id}/force-approve", summary="Force-approve pending task (admin)")
async def admin_force_approve(
    task_id: str,
    body: TaskActionBody,
    current_user: dict = Depends(require_company_admin_or_super),
):
    admin = serialize_user(current_user)
    result = await _svc().admin_force_approve(task_id, admin, body.comment or "")
    return {"success": True, **result}


@router.post("/admin/instances/{instance_id}/cancel", summary="Cancel active workflow")
async def admin_cancel(instance_id: str, current_user: dict = Depends(require_company_admin_or_super)):
    admin = serialize_user(current_user)
    result = await _svc().admin_cancel_instance(instance_id, admin)
    return result
