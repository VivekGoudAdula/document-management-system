from datetime import datetime, timezone
from typing import Any

from bson import ObjectId


def build_retention_policy_doc(
    *,
    policy_name: str,
    document_types: list[str],
    retention_days: int,
    auto_archive: bool,
    auto_delete: bool,
    legal_hold_enabled: bool,
    is_active: bool,
    created_by: str,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    return {
        "policy_name": policy_name.strip(),
        "document_types": [x.strip().upper() for x in document_types if x and str(x).strip()],
        "retention_days": int(retention_days),
        "auto_archive": bool(auto_archive),
        "auto_delete": bool(auto_delete),
        "legal_hold_enabled": bool(legal_hold_enabled),
        "is_active": bool(is_active),
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }


def serialize_retention_policy(doc: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "policy_name": doc.get("policy_name") or "",
        "document_types": list(doc.get("document_types") or []),
        "retention_days": int(doc.get("retention_days") or 0),
        "auto_archive": bool(doc.get("auto_archive", False)),
        "auto_delete": bool(doc.get("auto_delete", False)),
        "legal_hold_enabled": bool(doc.get("legal_hold_enabled", False)),
        "is_active": bool(doc.get("is_active", True)),
        "created_by": str(doc.get("created_by") or ""),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def build_archived_document_doc(
    *,
    original_document_id: ObjectId,
    transaction_mongo_id: str,
    public_transaction_id: str | None,
    file_name: str,
    original_name: str,
    stored_relative_path: str,
    archived_by_policy: ObjectId | None,
    archive_reason: str,
    restore_available: bool,
    archived_by_user_id: str,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    return {
        "original_document_id": original_document_id,
        "transaction_id": transaction_mongo_id,
        "public_transaction_id": public_transaction_id,
        "file_name": file_name,
        "original_name": original_name,
        "stored_relative_path": stored_relative_path.replace("\\", "/"),
        "archived_at": now,
        "archived_by_policy": archived_by_policy,
        "archived_by_user_id": archived_by_user_id,
        "restore_available": restore_available,
        "archive_reason": archive_reason,
    }


def serialize_archived_document(doc: dict[str, Any]) -> dict[str, Any]:
    pid = doc.get("archived_by_policy")
    return {
        "id": str(doc["_id"]),
        "original_document_id": str(doc.get("original_document_id") or ""),
        "transaction_id": doc.get("transaction_id") or "",
        "public_transaction_id": doc.get("public_transaction_id"),
        "file_name": doc.get("file_name") or "",
        "original_name": doc.get("original_name") or "",
        "stored_relative_path": doc.get("stored_relative_path") or "",
        "archived_at": doc.get("archived_at"),
        "archived_by_policy": str(pid) if pid is not None else None,
        "restore_available": bool(doc.get("restore_available", True)),
        "archive_reason": doc.get("archive_reason") or "",
    }
