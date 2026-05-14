"""Optional first-run demo data for audit & retention modules."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.retention_model import build_retention_policy_doc


async def seed_audit_retention_if_empty(db: AsyncIOMotorDatabase) -> None:
    if await db["audit_logs"].count_documents({}) > 0:
        return
    now = datetime.now(timezone.utc)
    samples: list[dict[str, Any]] = [
        {
            "event_type": "document_upload",
            "entity_type": "procurement_document",
            "entity_id": "demo-doc-1",
            "transaction_id": None,
            "performed_by": {"user_id": "system", "name": "Governance", "role": "system"},
            "metadata": {"document_name": "sample_po.pdf", "document_type": "PO"},
            "timestamp": now - timedelta(hours=26),
            "status": "success",
        },
        {
            "event_type": "workflow_started",
            "entity_type": "workflow_instance",
            "entity_id": "demo-wf-1",
            "transaction_id": None,
            "performed_by": {"user_id": "system", "name": "Governance", "role": "system"},
            "metadata": {"template_name": "Procurement Approval"},
            "timestamp": now - timedelta(hours=25),
            "status": "success",
        },
        {
            "event_type": "user_login",
            "entity_type": "user",
            "entity_id": None,
            "transaction_id": None,
            "performed_by": {"user_id": "system", "name": "Auditor", "role": "admin"},
            "metadata": {"ip_address": "127.0.0.1"},
            "timestamp": now - timedelta(hours=2),
            "status": "success",
        },
        {
            "event_type": "retention_applied",
            "entity_type": "retention_engine",
            "entity_id": None,
            "transaction_id": None,
            "performed_by": {"user_id": "system", "name": "Governance", "role": "system"},
            "metadata": {"archived": 0, "skipped_legal_hold": 0},
            "timestamp": now - timedelta(days=1),
            "status": "success",
        },
    ]
    await db["audit_logs"].insert_many(samples)

    if await db["retention_policies"].count_documents({}) == 0:
        pol = build_retention_policy_doc(
            policy_name="Procurement Retention Policy",
            document_types=["PO", "GRN", "WB", "INV"],
            retention_days=2555,
            auto_archive=False,
            auto_delete=False,
            legal_hold_enabled=True,
            is_active=True,
            created_by="system",
        )
        await db["retention_policies"].insert_one(pol)
