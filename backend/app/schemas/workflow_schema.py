from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class WorkflowStageIn(BaseModel):
    stage_name: str = Field(..., min_length=1, max_length=120)
    assigned_user_id: str | None = Field(
        None,
        max_length=32,
        description="When set, this user must approve the stage (overrides role-based routing).",
    )


class WorkflowLevelIn(BaseModel):
    level_order: int = Field(..., ge=1)
    stage_name: str = Field(..., min_length=1, max_length=120)
    approver_user_id: str = Field(..., min_length=1)
    approver_role: str = Field(default="employee", max_length=64)


class DmsWorkflowTemplateCreateRequest(BaseModel):
    company_id: str | None = None
    department_id: str
    document_type_id: str | None = None
    workflow_name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    levels: list[WorkflowLevelIn] = Field(..., min_length=1)


class WorkflowTemplateCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field("", max_length=2000)
    stages: list[WorkflowStageIn] = Field(..., min_length=1)
    activate_for_procurement: bool = Field(
        True,
        description="When true, this template becomes the only active procurement workflow; others are deactivated.",
    )


class WorkflowTemplateOut(BaseModel):
    id: str
    name: str
    description: str
    is_active: bool = True
    stages: list[dict[str, Any]]
    created_by: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class TaskActionBody(BaseModel):
    comment: str = Field("", max_length=4000)


class WorkflowReassignBody(BaseModel):
    assignee_user_id: str = Field(..., min_length=1)


class WorkflowInstanceOut(BaseModel):
    id: str
    workflow_template_id: str
    transaction_id: str
    current_stage: int
    status: str
    started_by: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    updated_at: datetime | None = None


class WorkflowTaskOut(BaseModel):
    id: str
    workflow_instance_id: str
    transaction_id: str
    assigned_to: str
    stage_order: int
    stage_name: str
    status: str
    priority: str = "normal"
    comments: list[dict[str, Any]] = Field(default_factory=list)
    action_taken: str | None = None
    created_at: datetime | None = None
    completed_at: datetime | None = None
    assignee_name: str | None = None
    assignee_email: str | None = None


class WorkflowHistoryEvent(BaseModel):
    at: datetime | None = None
    user_id: str | None = None
    action: str
    stage: int | None = None
    stage_name: str | None = None
    comment: str | None = None
    meta: dict[str, Any] | None = None
