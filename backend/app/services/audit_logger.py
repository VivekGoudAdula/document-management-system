"""Low-level immutable audit log writer — prefer AuditService.log_event for new code."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.audit_constants import event_category, normalize_event_type

logger = logging.getLogger(__name__)


def user_snapshot(user: dict | None) -> dict[str, Any]:
    if not user:
        return {"user_id": None, "name": "System", "email": None, "role": "system"}
    return {
        "user_id": str(user.get("id") or user.get("_id") or ""),
        "name": (user.get("full_name") or "").strip() or (user.get("email") or "User"),
        "email": user.get("email"),
        "role": str(user.get("role") or ""),
    }


def build_audit_document(
    *,
    event_type: str,
    performed_by: dict[str, Any],
    company_id: str | None = None,
    department_id: str | None = None,
    document_id: str | None = None,
    document_type_id: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    transaction_id: str | None = None,
    target_entity: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
    message: str | None = None,
    status: str = "success",
) -> dict[str, Any]:
    et = normalize_event_type(event_type)
    meta = dict(metadata or {})
    ts = datetime.now(timezone.utc)
    doc_id = document_id or (entity_id if (entity_type or "").lower() in ("document", "dms_document") else None)
    tgt = target_entity
    if tgt is None and doc_id:
        tgt = {
            "entity_type": "document",
            "entity_id": doc_id,
            "entity_name": meta.get("document_name") or meta.get("original_name") or meta.get("title"),
        }
    return {
        "company_id": company_id,
        "department_id": department_id,
        "document_id": doc_id,
        "document_type_id": document_type_id,
        "event_type": et,
        "event_category": event_category(et),
        "status": status,
        "performed_by": performed_by,
        "entity_type": entity_type or (tgt or {}).get("entity_type") or "",
        "entity_id": entity_id or doc_id,
        "transaction_id": transaction_id,
        "target_entity": tgt or {},
        "metadata": meta,
        "message": message or et.replace("_", " ").capitalize(),
        "timestamp": ts,
        "created_at": ts,
    }


async def insert_audit_document(db: AsyncIOMotorDatabase, doc: dict[str, Any]) -> None:
    """Append-only insert. Never update or delete via this module."""
    try:
        await db["audit_logs"].insert_one(doc)
    except Exception:
        logger.exception("insert_audit_document failed event_type=%s", doc.get("event_type"))


async def create_audit_log(
    db: AsyncIOMotorDatabase,
    *,
    event_type: str,
    entity_type: str,
    entity_id: str | None = None,
    transaction_id: str | None = None,
    user: dict | None = None,
    metadata: dict[str, Any] | None = None,
    status: str = "success",
    client_ip: str | None = None,
    company_id: str | None = None,
    department_id: str | None = None,
    document_id: str | None = None,
    document_type_id: str | None = None,
    message: str | None = None,
    target_entity: dict[str, Any] | None = None,
) -> None:
    """Backward-compatible wrapper — delegates to extended schema insert."""
    meta = dict(metadata or {})
    if client_ip:
        meta.setdefault("ip_address", client_ip)
    doc_id = document_id
    if not doc_id and entity_type in ("dms_document", "document") and entity_id:
        doc_id = entity_id
    doc = build_audit_document(
        event_type=event_type,
        performed_by=user_snapshot(user),
        company_id=company_id or meta.pop("company_id", None),
        department_id=department_id or meta.pop("department_id", None),
        document_id=doc_id,
        document_type_id=document_type_id or meta.get("document_type_id"),
        entity_type=entity_type,
        entity_id=entity_id,
        transaction_id=transaction_id,
        target_entity=target_entity,
        metadata=meta,
        message=message,
        status=status,
    )
    await insert_audit_document(db, doc)
