"""One-time collection shape migrations for Ultrion DMS."""

from __future__ import annotations

import logging

from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)


async def ensure_legacy_transaction_documents_collection(db: AsyncIOMotorDatabase) -> None:
    """Move legacy `documents` (transaction attachments) to `transaction_documents` so `documents` is free for the enterprise repository.

    Legacy rows contain `transaction_id` and do not contain `document_type_id`.
    """
    names = await db.list_collection_names()
    if "transaction_documents" in names:
        return
    if "documents" not in names:
        return
    sample = await db["documents"].find_one({})
    if sample is None:
        return
    # Enterprise repository documents always have document_type_id
    if sample.get("document_type_id") is not None:
        return
    if "transaction_id" not in sample:
        return
    try:
        await db["documents"].rename("transaction_documents")
        logger.info("Renamed legacy collection documents -> transaction_documents")
    except Exception as exc:
        logger.warning("Could not rename legacy documents collection: %s", exc)
