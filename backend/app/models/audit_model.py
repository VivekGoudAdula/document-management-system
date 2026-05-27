from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from app.core.audit_constants import event_category as resolve_event_category
from app.core.audit_constants import event_label, normalize_event_type


def serialize_audit_log(doc: dict[str, Any]) -> dict[str, Any]:
    et = doc.get("event_type") or ""
    meta = doc.get("metadata") or {}
    ts = doc.get("timestamp") or doc.get("created_at")
    tgt = doc.get("target_entity") or {}
    return {
        "id": str(doc["_id"]),
        "company_id": doc.get("company_id"),
        "department_id": doc.get("department_id"),
        "document_id": doc.get("document_id"),
        "document_type_id": doc.get("document_type_id"),
        "event_type": et,
        "event_type_normalized": normalize_event_type(et),
        "event_category": doc.get("event_category") or resolve_event_category(et),
        "entity_type": doc.get("entity_type") or "",
        "entity_id": doc.get("entity_id"),
        "transaction_id": doc.get("transaction_id"),
        "performed_by": doc.get("performed_by") or {},
        "target_entity": tgt,
        "metadata": meta,
        "message": doc.get("message") or event_label(et, metadata=meta),
        "timestamp": ts,
        "created_at": doc.get("created_at") or ts,
        "status": doc.get("status") or "success",
    }


def timeline_row(
    *,
    source: str,
    event_type: str,
    label: str,
    timestamp: datetime | None,
    performed_by: dict[str, Any] | None,
    metadata: dict[str, Any] | None,
    status: str = "success",
    message: str | None = None,
    event_category: str | None = None,
    document_id: str | None = None,
) -> dict[str, Any]:
    et = normalize_event_type(event_type)
    meta = metadata or {}
    return {
        "source": source,
        "event_type": et,
        "event_category": event_category or resolve_event_category(et),
        "label": label or event_label(et, metadata=meta),
        "message": message or event_label(et, metadata=meta),
        "timestamp": timestamp.isoformat() if isinstance(timestamp, datetime) else timestamp,
        "performed_by": performed_by or {},
        "metadata": meta,
        "status": status,
        "document_id": document_id,
    }


def oid_str(value: str | ObjectId | None) -> str | None:
    if value is None:
        return None
    return str(value)
