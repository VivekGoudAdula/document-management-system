"""Central immutable audit log writer — use from services/routes (no circular imports)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)


def user_snapshot(user: dict | None) -> dict[str, Any]:
    if not user:
        return {"user_id": None, "name": "System", "role": "system"}
    return {
        "user_id": str(user.get("id") or user.get("_id") or ""),
        "name": (user.get("full_name") or "").strip() or (user.get("email") or "User"),
        "role": str(user.get("role") or ""),
    }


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
) -> None:
    """Append-only governance event. Failures are logged and never break callers."""
    try:
        meta = dict(metadata or {})
        if client_ip:
            meta.setdefault("ip_address", client_ip)
        doc: dict[str, Any] = {
            "event_type": event_type,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "transaction_id": transaction_id,
            "performed_by": user_snapshot(user),
            "metadata": meta,
            "timestamp": datetime.now(timezone.utc),
            "status": status,
        }
        await db["audit_logs"].insert_one(doc)
    except Exception:
        logger.exception("create_audit_log failed event_type=%s", event_type)
