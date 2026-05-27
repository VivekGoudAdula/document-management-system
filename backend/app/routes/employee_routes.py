from fastapi import APIRouter, Depends

from app.core.database import get_database
from app.core.dependencies import require_employee
from app.models.user_model import serialize_user
from app.schemas.employee_schema import ChangePasswordRequest
from app.services.employee_service import EmployeeService

router = APIRouter(prefix="/api/employee", tags=["Employee"])


def _svc() -> EmployeeService:
    return EmployeeService(get_database())


@router.get("/dashboard", summary="Employee operational dashboard")
async def employee_dashboard(current_user: dict = Depends(require_employee)):
    user = serialize_user(current_user)
    data = await _svc().dashboard(user_id=user["id"], user=current_user)
    return {"success": True, **data}


@router.get("/tasks", summary="Employee workflow tasks (compat: use /api/workflows/my-tasks)")
async def employee_tasks(current_user: dict = Depends(require_employee)):
    from app.services.workflow_service import WorkflowService

    user = serialize_user(current_user)
    items = await WorkflowService(get_database()).my_tasks(user=user, status_filter=None, from_date=None, search=None)
    pending = [t for t in items if t.get("status") == "pending"]
    return {
        "success": True,
        "pending_approvals": pending,
        "assigned_workflows": pending,
        "rejected_documents": [t for t in items if t.get("status") == "rejected"],
        "review_requests": pending,
        "items": items,
    }


@router.get("/profile", summary="Current employee profile")
async def employee_profile(current_user: dict = Depends(require_employee)):
    return {"success": True, "user": serialize_user(current_user)}


@router.put("/password", summary="Change own password")
async def employee_change_password(
    payload: ChangePasswordRequest,
    current_user: dict = Depends(require_employee),
):
    await _svc().change_password(
        user_id=str(current_user["_id"]),
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return {"success": True, "message": "Password updated"}
