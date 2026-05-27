"""Canonical audit event types, categories, and display helpers."""

from __future__ import annotations

from typing import Any

# Legacy event_type values still present in historical rows
LEGACY_EVENT_ALIASES: dict[str, str] = {
    "document_upload": "document_uploaded",
    "document_delete": "document_deleted",
    "document_preview": "document_previewed",
    "workflow_started": "document_workflow_started",
    "workflow_approved": "document_workflow_approved",
    "workflow_completed": "document_workflow_completed",
    "workflow_rejected": "document_workflow_rejected",
    "workflow_returned": "document_workflow_rejected",
    "employee_created": "user_created",
    "employee_updated": "user_updated",
    "organization_created": "user_created",
    "retention_applied": "document_retention_applied",
    "document_archived": "document_deleted",
    "document_restored": "document_restored",
    "password_reset": "user_updated",
}

EVENT_CATEGORIES: dict[str, str] = {
    "document_uploaded": "document",
    "document_previewed": "document",
    "document_downloaded": "document",
    "document_metadata_updated": "document",
    "document_deleted": "document",
    "document_restored": "document",
    "document_shared": "document",
    "document_permission_changed": "document",
    "document_workflow_started": "workflow",
    "document_workflow_approved": "workflow",
    "document_workflow_rejected": "workflow",
    "document_workflow_completed": "workflow",
    "document_version_uploaded": "document",
    "document_version_restored": "document",
    "document_version_previewed": "document",
    "document_version_downloaded": "document",
    "document_retention_applied": "retention",
    "user_login": "security",
    "user_logout": "security",
    "user_created": "user_management",
    "user_updated": "user_management",
    "department_created": "system",
    "category_created": "system",
    "document_type_created": "system",
    "workflow_created": "system",
    "workflow_updated": "system",
    "security_access_denied": "security",
    # Legacy / procurement (kept for reads)
    "procurement_transaction_created": "document",
    "status_changed": "workflow",
    "retention_policy_created": "retention",
    "retention_policy_updated": "retention",
    "legal_hold_toggled": "retention",
    "legal_hold_released": "retention",
}

EVENT_LABELS: dict[str, str] = {
    "document_uploaded": "Document uploaded",
    "document_previewed": "Document viewed",
    "document_downloaded": "Document downloaded",
    "document_metadata_updated": "Metadata updated",
    "document_deleted": "Document deleted",
    "document_restored": "Document restored",
    "document_shared": "Document shared",
    "document_permission_changed": "Permissions changed",
    "document_workflow_started": "Workflow started",
    "document_workflow_approved": "Workflow stage approved",
    "document_workflow_rejected": "Workflow rejected",
    "document_workflow_completed": "Workflow completed",
    "document_version_uploaded": "New version uploaded",
    "document_version_restored": "Version restored",
    "document_version_previewed": "Historical version viewed",
    "document_version_downloaded": "Historical version downloaded",
    "document_retention_applied": "Retention policy applied",
    "user_login": "User login",
    "user_logout": "User logout",
    "user_created": "User created",
    "user_updated": "User updated",
    "department_created": "Department created",
    "category_created": "Category created",
    "document_type_created": "Document type created",
    "workflow_created": "Workflow created",
    "workflow_updated": "Workflow updated",
    "security_access_denied": "Access denied",
}


def normalize_event_type(event_type: str) -> str:
    et = (event_type or "").strip()
    return LEGACY_EVENT_ALIASES.get(et, et)


def event_category(event_type: str) -> str:
    et = normalize_event_type(event_type)
    if et in EVENT_CATEGORIES:
        return EVENT_CATEGORIES[et]
    if et.startswith("document_"):
        return "document"
    if et.startswith("workflow") or "workflow" in et:
        return "workflow"
    if et in ("user_login", "user_logout", "password_reset", "security_access_denied"):
        return "security"
    if et.startswith("retention") or et.startswith("legal_hold"):
        return "retention"
    if et.startswith("employee_") or et.startswith("user_"):
        return "user_management"
    return "system"


def event_label(event_type: str, *, metadata: dict[str, Any] | None = None) -> str:
    et = normalize_event_type(event_type)
    meta = metadata or {}
    if et == "document_workflow_approved" and meta.get("stage"):
        return f'Approved stage "{meta.get("stage")}"'
    if et == "document_workflow_rejected" and meta.get("stage"):
        return f'Rejected at "{meta.get("stage")}"'
    if et in EVENT_LABELS:
        return EVENT_LABELS[et]
    return et.replace("_", " ").title()


def dms_workflow_transaction_id(document_id: str | object) -> str:
    return f"dms:{document_id}"
