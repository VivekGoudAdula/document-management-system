"""Immutable document version rows — file blobs and per-version metadata."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from bson import ObjectId


def _now() -> datetime:
    return datetime.now(timezone.utc)


def build_document_version_doc(
    *,
    document_id: ObjectId,
    version_number: int,
    file_name: str,
    original_file_name: str,
    file_path: str,
    file_size: int,
    mime_type: str,
    uploaded_by: dict[str, Any],
    metadata_values: dict[str, Any] | None = None,
    change_summary: str = "",
    workflow_instance_id: ObjectId | None = None,
    workflow_status: str = "none",
    is_restored_version: bool = False,
    restored_from_version: int | None = None,
) -> dict[str, Any]:
    now = _now()
    row: dict[str, Any] = {
        "document_id": str(document_id),
        "version_number": int(version_number),
        "file_name": file_name,
        "original_file_name": original_file_name,
        "file_path": file_path,
        "file_size": int(file_size),
        "mime_type": mime_type,
        "uploaded_by": uploaded_by,
        "change_summary": (change_summary or "").strip()[:2000],
        "metadata_values": dict(metadata_values or {}),
        "workflow_status": workflow_status or "none",
        "is_restored_version": bool(is_restored_version),
        "restored_from_version": restored_from_version,
        "created_at": now,
    }
    if workflow_instance_id is not None:
        row["workflow_instance_id"] = workflow_instance_id
    return row


def serialize_document_version(
    doc: dict[str, Any],
    *,
    is_current: bool = False,
) -> dict[str, Any]:
    ub = doc.get("uploaded_by") or {}
    wid = doc.get("workflow_instance_id")
    return {
        "id": str(doc["_id"]),
        "document_id": str(doc.get("document_id") or ""),
        "version_number": int(doc.get("version_number") or 1),
        "file_name": doc.get("file_name") or "",
        "original_file_name": doc.get("original_file_name") or "",
        "file_path": doc.get("file_path") or "",
        "file_size": int(doc.get("file_size") or 0),
        "mime_type": doc.get("mime_type") or "",
        "uploaded_by": ub,
        "change_summary": doc.get("change_summary") or "",
        "metadata_values": doc.get("metadata_values") or {},
        "workflow_instance_id": str(wid) if wid is not None else None,
        "workflow_status": doc.get("workflow_status") or "none",
        "is_restored_version": bool(doc.get("is_restored_version", False)),
        "restored_from_version": doc.get("restored_from_version"),
        "is_current": is_current,
        "created_at": doc.get("created_at"),
    }
