"""Domain-agnostic DMS entities: departments, categories, document types, repository documents, access rules."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

METADATA_FIELD_TYPES = frozenset({"text", "number", "date", "select", "boolean"})


def _now() -> datetime:
    return datetime.now(timezone.utc)


def build_department_doc(
    *,
    company_id: ObjectId,
    name: str,
    description: str,
    created_by: str,
    is_active: bool = True,
    poc_user_id: ObjectId | None = None,
) -> dict[str, Any]:
    now = _now()
    row: dict[str, Any] = {
        "company_id": company_id,
        "name": name.strip(),
        "description": (description or "").strip(),
        "is_active": is_active,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }
    if poc_user_id is not None:
        row["poc_user_id"] = poc_user_id
    return row


def serialize_department(doc: dict[str, Any]) -> dict[str, Any]:
    cid = doc.get("company_id")
    poc = doc.get("poc_user_id")
    return {
        "id": str(doc["_id"]),
        "company_id": str(cid) if cid is not None else None,
        "name": doc.get("name") or "",
        "description": doc.get("description") or "",
        "poc_user_id": str(poc) if poc is not None else None,
        "is_active": bool(doc.get("is_active", True)),
        "created_by": doc.get("created_by"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def build_document_category_doc(
    *,
    company_id: ObjectId,
    department_id: ObjectId,
    name: str,
    description: str,
    workflow_template_id: ObjectId | None = None,
    is_active: bool = True,
) -> dict[str, Any]:
    now = _now()
    row: dict[str, Any] = {
        "company_id": company_id,
        "department_id": department_id,
        "name": name.strip(),
        "description": (description or "").strip(),
        "is_active": is_active,
        "created_at": now,
        "updated_at": now,
    }
    if workflow_template_id is not None:
        row["workflow_template_id"] = workflow_template_id
    return row


def serialize_document_category(doc: dict[str, Any]) -> dict[str, Any]:
    cid = doc.get("company_id")
    did = doc.get("department_id")
    wid = doc.get("workflow_template_id")
    return {
        "id": str(doc["_id"]),
        "company_id": str(cid) if cid is not None else None,
        "department_id": str(did) if did is not None else None,
        "name": doc.get("name") or "",
        "description": doc.get("description") or "",
        "workflow_template_id": str(wid) if wid is not None else None,
        "is_active": bool(doc.get("is_active", True)),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def normalize_metadata_schema(raw: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in raw or []:
        fn = (item.get("field_name") or "").strip()
        if not fn:
            continue
        ft = (item.get("field_type") or "text").strip().lower()
        if ft not in METADATA_FIELD_TYPES:
            ft = "text"
        row: dict[str, Any] = {
            "field_name": fn,
            "field_type": ft,
            "required": bool(item.get("required")),
        }
        if ft == "select" and isinstance(item.get("options"), list):
            row["options"] = [str(x) for x in item["options"] if str(x).strip()]
        out.append(row)
    return out


def build_document_type_doc(
    *,
    company_id: ObjectId,
    department_id: ObjectId,
    category_id: ObjectId,
    name: str,
    code: str,
    description: str,
    allowed_extensions: list[str],
    workflow_template_id: ObjectId | None,
    retention_policy_id: ObjectId | None,
    metadata_schema: list[dict[str, Any]],
    workflow_required: bool = False,
    is_active: bool = True,
) -> dict[str, Any]:
    now = _now()
    exts = [e.lower().strip().lstrip(".") for e in (allowed_extensions or []) if str(e).strip()]
    row: dict[str, Any] = {
        "company_id": company_id,
        "department_id": department_id,
        "category_id": category_id,
        "name": name.strip(),
        "code": (code or "").strip().upper()[:32],
        "description": (description or "").strip(),
        "allowed_extensions": exts,
        "metadata_schema": normalize_metadata_schema(metadata_schema),
        "workflow_required": bool(workflow_required),
        "is_active": is_active,
        "created_at": now,
        "updated_at": now,
    }
    if workflow_template_id is not None:
        row["workflow_template_id"] = workflow_template_id
    if retention_policy_id is not None:
        row["retention_policy_id"] = retention_policy_id
    return row


def serialize_document_type(doc: dict[str, Any]) -> dict[str, Any]:
    cid = doc.get("company_id")
    did = doc.get("department_id")
    cat = doc.get("category_id")
    wid = doc.get("workflow_template_id")
    rid = doc.get("retention_policy_id")
    return {
        "id": str(doc["_id"]),
        "company_id": str(cid) if cid is not None else None,
        "department_id": str(did) if did is not None else None,
        "category_id": str(cat) if cat is not None else None,
        "name": doc.get("name") or "",
        "code": doc.get("code") or "",
        "description": doc.get("description") or "",
        "allowed_extensions": doc.get("allowed_extensions") or [],
        "workflow_template_id": str(wid) if wid is not None else None,
        "workflow_required": bool(doc.get("workflow_required", False)),
        "retention_policy_id": str(rid) if rid is not None else None,
        "metadata_schema": doc.get("metadata_schema") or [],
        "is_active": bool(doc.get("is_active", True)),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def build_repository_document_doc(
    *,
    company_id: ObjectId,
    department_id: ObjectId,
    category_id: ObjectId,
    document_type_id: ObjectId,
    title: str,
    description: str,
    metadata_values: dict[str, Any],
    tags: list[str] | None = None,
    file_name: str,
    original_name: str,
    file_path: str,
    file_size: int,
    mime_type: str,
    uploaded_by: ObjectId,
    version: int = 1,
    status: str = "active",
    workflow_status: str | None = None,
    retention_policy_id: ObjectId | None = None,
    legacy_procurement_document_id: ObjectId | None = None,
    legacy_procurement_transaction_id: ObjectId | None = None,
) -> dict[str, Any]:
    now = _now()
    row: dict[str, Any] = {
        "company_id": company_id,
        "department_id": department_id,
        "category_id": category_id,
        "document_type_id": document_type_id,
        "title": (title or original_name or "Document").strip()[:500],
        "description": (description or "").strip()[:2000],
        "metadata_values": dict(metadata_values or {}),
        "tags": list(tags or []),
        "file_name": file_name,
        "original_name": original_name,
        "file_path": file_path,
        "file_size": int(file_size),
        "mime_type": mime_type,
        "uploaded_by": uploaded_by,
        "version": int(version),
        "status": status,
        "workflow_status": workflow_status or "none",
        "lifecycle_status": "active",
        "legal_hold": False,
        # Governance soft-delete fields.
        "is_deleted": False,
        "deleted_at": None,
        "deleted_by": None,
        "ai_processed": False,
        "created_at": now,
        "updated_at": now,
        "uploaded_at": now,
    }
    if retention_policy_id is not None:
        row["retention_policy_id"] = retention_policy_id
    if legacy_procurement_document_id is not None:
        row["legacy_procurement_document_id"] = legacy_procurement_document_id
    if legacy_procurement_transaction_id is not None:
        row["legacy_procurement_transaction_id"] = legacy_procurement_transaction_id
    return row


def serialize_repository_document(
    doc: dict[str, Any],
    *,
    department_name: str | None = None,
    category_name: str | None = None,
    type_name: str | None = None,
    type_code: str | None = None,
    uploader_name: str | None = None,
) -> dict[str, Any]:
    cid = doc.get("company_id")
    did = doc.get("department_id")
    cat = doc.get("category_id")
    tid = doc.get("document_type_id")
    ub = doc.get("uploaded_by")
    rpid = doc.get("retention_policy_id")
    lpd = doc.get("legacy_procurement_document_id")
    lpt = doc.get("legacy_procurement_transaction_id")
    return {
        "id": str(doc["_id"]),
        "company_id": str(cid) if cid is not None else None,
        "department_id": str(did) if did is not None else None,
        "category_id": str(cat) if cat is not None else None,
        "document_type_id": str(tid) if tid is not None else None,
        "department_name": department_name,
        "category_name": category_name,
        "document_type_name": type_name,
        "document_type_code": type_code,
        "uploader_name": uploader_name,
        "title": doc.get("title") or "",
        "description": doc.get("description") or "",
        "metadata_values": doc.get("metadata_values") or {},
        "tags": list(doc.get("tags") or []),
        "file_name": doc.get("file_name") or "",
        "original_name": doc.get("original_name") or "",
        "file_path": doc.get("file_path") or "",
        "file_size": int(doc.get("file_size") or 0),
        "mime_type": doc.get("mime_type") or "",
        "uploaded_by": str(ub) if ub is not None else None,
        "version": int(doc.get("current_version") or doc.get("version") or 1),
        "current_version": int(doc.get("current_version") or doc.get("version") or 1),
        "latest_version_id": str(doc.get("latest_version_id")) if doc.get("latest_version_id") else None,
        "status": doc.get("status") or "active",
        "workflow_status": doc.get("workflow_status") or "none",
        "lifecycle_status": doc.get("lifecycle_status") or "active",
        "legal_hold": bool(doc.get("legal_hold", False)),
        "is_deleted": bool(doc.get("is_deleted", False)),
        "deleted_at": doc.get("deleted_at"),
        "deleted_by": str(doc.get("deleted_by")) if doc.get("deleted_by") else None,
        "ai_processed": bool(doc.get("ai_processed", False)),
        "retention_policy_id": str(rpid) if rpid is not None else None,
        "legacy_procurement_document_id": str(lpd) if lpd is not None else None,
        "legacy_procurement_transaction_id": str(lpt) if lpt is not None else None,
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
        "uploaded_at": doc.get("uploaded_at"),
    }


def build_access_rule_doc(
    *,
    company_id: ObjectId,
    department_id: ObjectId | None,
    role: str,
    permissions: dict[str, bool],
    created_by: str,
) -> dict[str, Any]:
    now = _now()
    perms = {
        "view": bool(permissions.get("view", True)),
        "upload": bool(permissions.get("upload", False)),
        "edit": bool(permissions.get("edit", False)),
        "delete": bool(permissions.get("delete", False)),
        "approve": bool(permissions.get("approve", False)),
    }
    row: dict[str, Any] = {
        "company_id": company_id,
        "role": (role or "employee").strip().lower(),
        "permissions": perms,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }
    if department_id is not None:
        row["department_id"] = department_id
    return row


def serialize_access_rule(doc: dict[str, Any]) -> dict[str, Any]:
    cid = doc.get("company_id")
    did = doc.get("department_id")
    return {
        "id": str(doc["_id"]),
        "company_id": str(cid) if cid is not None else None,
        "department_id": str(did) if did is not None else None,
        "role": doc.get("role") or "employee",
        "permissions": doc.get("permissions") or {},
        "created_by": doc.get("created_by"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }
