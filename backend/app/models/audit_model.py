from datetime import datetime, timezone
from typing import Any

from bson import ObjectId


def serialize_audit_log(doc: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "event_type": doc.get("event_type") or "",
        "entity_type": doc.get("entity_type") or "",
        "entity_id": doc.get("entity_id"),
        "transaction_id": doc.get("transaction_id"),
        "performed_by": doc.get("performed_by") or {},
        "metadata": doc.get("metadata") or {},
        "timestamp": doc.get("timestamp"),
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
) -> dict[str, Any]:
    return {
        "source": source,
        "event_type": event_type,
        "label": label,
        "timestamp": timestamp.isoformat() if timestamp else None,
        "performed_by": performed_by or {},
        "metadata": metadata or {},
        "status": status,
    }


def oid_str(value: str | ObjectId | None) -> str | None:
    if value is None:
        return None
    return str(value)
