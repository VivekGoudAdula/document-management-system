"""Pydantic schemas for configurable DMS admin and repository APIs."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class DepartmentCreateRequest(BaseModel):
    company_id: str | None = Field(default=None, min_length=1)
    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)


class DepartmentUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None


class CategoryCreateRequest(BaseModel):
    company_id: str | None = Field(default=None, min_length=1)
    department_id: str
    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    workflow_template_id: str | None = None


class CategoryUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    workflow_template_id: str | None = None
    is_active: bool | None = None


class MetadataFieldSchema(BaseModel):
    field_name: str = Field(..., min_length=1, max_length=128)
    field_type: Literal["text", "number", "date", "select", "boolean"] = "text"
    required: bool = False
    options: list[str] | None = None


class WorkflowLevelIn(BaseModel):
    level_order: int = Field(..., ge=1)
    stage_name: str = Field(..., min_length=1, max_length=120)
    approver_user_id: str = Field(..., min_length=1)
    approver_role: str = Field(default="employee", max_length=64)


class DocumentTypeWorkflowIn(BaseModel):
    workflow_name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    levels: list[WorkflowLevelIn] = Field(..., min_length=1)


class DocumentTypeCreateRequest(BaseModel):
    company_id: str | None = Field(default=None, min_length=1)
    department_id: str
    category_id: str
    name: str = Field(..., min_length=1, max_length=200)
    code: str = Field(..., min_length=1, max_length=32)
    description: str = Field(default="", max_length=2000)
    allowed_extensions: list[str] = Field(default_factory=list)
    workflow_required: bool = False
    workflow_template_id: str | None = None
    workflow: DocumentTypeWorkflowIn | None = None
    retention_policy_id: str | None = None
    metadata_schema: list[MetadataFieldSchema] = Field(default_factory=list)


class DocumentTypeUpdateRequest(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    allowed_extensions: list[str] | None = None
    workflow_required: bool | None = None
    workflow_template_id: str | None = None
    workflow: DocumentTypeWorkflowIn | None = None
    retention_policy_id: str | None = None
    metadata_schema: list[MetadataFieldSchema] | None = None
    is_active: bool | None = None


class AccessRuleCreateRequest(BaseModel):
    company_id: str
    department_id: str | None = None
    role: Literal["admin", "employee"] = "employee"
    permissions: dict[str, bool] = Field(default_factory=dict)


class AccessRuleUpdateRequest(BaseModel):
    department_id: str | None = None
    permissions: dict[str, bool] | None = None


class RepositoryDocumentUploadForm(BaseModel):
    """Metadata for multipart upload (validated separately from file)."""

    company_id: str | None = Field(default=None, min_length=1)
    department_id: str
    category_id: str
    document_type_id: str
    title: str = Field(default="", max_length=500)
    description: str = Field(default="", max_length=2000)
    metadata_values: dict[str, Any] = Field(default_factory=dict)


class DocumentEditRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    tags: list[str] | None = None
    category_id: str | None = None
    document_type_id: str | None = None
    metadata_values: dict[str, Any] | None = None


class DocumentShareRequest(BaseModel):
    share_type: Literal["user", "department"] = Field(default="user")
    permission: Literal["view", "edit"] = Field(default="view")
    shared_user_id: str | None = None
    shared_department_id: str | None = None
    expires_at: str | None = Field(default=None, description="YYYY-MM-DD (optional)")
