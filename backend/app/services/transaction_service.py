import re
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.transaction_model import build_transaction_document, serialize_transaction


def _parse_day_start(value: str) -> datetime:
    try:
        y, m, d = value.strip().split("-")
        return datetime(int(y), int(m), int(d), tzinfo=timezone.utc)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid start_date (use YYYY-MM-DD)",
        ) from exc


def _parse_day_end(value: str) -> datetime:
    dt = _parse_day_start(value)
    return dt.replace(hour=23, minute=59, second=59, microsecond=999999)


class TransactionService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.transactions = db["transactions"]
        self.documents = db["documents"]

    async def create(self, payload, user_id: str) -> dict:
        po = payload.po_number.strip()
        txn_id = await self._allocate_txn_id(po)
        doc = build_transaction_document(
            txn_id=txn_id,
            po_number=payload.po_number,
            wb_number=payload.wb_number,
            grn_number=payload.grn_number,
            invoice_number=payload.invoice_number,
            created_by=user_id,
        )
        result = await self.transactions.insert_one(doc)
        created = await self.transactions.find_one({"_id": result.inserted_id})
        return serialize_transaction(created)

    async def _allocate_txn_id(self, po_number: str) -> str:
        base = f"TXN-{po_number.strip()}"
        existing = await self.transactions.find_one({"txn_id": base})
        if existing is None:
            return base
        n = 2
        while True:
            candidate = f"{base}-{n}"
            if await self.transactions.find_one({"txn_id": candidate}) is None:
                return candidate
            n += 1

    async def list_transactions(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        start_date: str | None,
        end_date: str | None,
        file_type: str | None,
    ) -> tuple[list[dict], int]:
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        skip = (page - 1) * page_size

        match: dict = {}
        if search and search.strip():
            rx = re.escape(search.strip())
            match["$or"] = [
                {"txn_id": {"$regex": rx, "$options": "i"}},
                {"po_number": {"$regex": rx, "$options": "i"}},
                {"wb_number": {"$regex": rx, "$options": "i"}},
                {"grn_number": {"$regex": rx, "$options": "i"}},
                {"invoice_number": {"$regex": rx, "$options": "i"}},
            ]
        if start_date:
            match.setdefault("created_at", {})["$gte"] = _parse_day_start(start_date)
        if end_date:
            match.setdefault("created_at", {})["$lte"] = _parse_day_end(end_date)

        if file_type and file_type.strip():
            ids = await self.documents.distinct(
                "transaction_id",
                {"status": "active", "file_type": file_type.strip().lower()},
            )
            type_clause = {"_id": {"$in": ids}}
            match = {"$and": [match, type_clause]} if match else type_clause

        total = await self.transactions.count_documents(match)

        # Cosmos DB (Mongo API) does not support $lookup with `let` + sub-pipeline.
        # Use a plain find + a separate $group on documents (no `let`), which is widely compatible.
        # Cosmos DB may exclude `created_at` from range indexes — order-by on it returns 400.
        # Use _id descending as a stable, usually-indexed proxy for "newest first".
        cursor_txn = self.transactions.find(match).sort("_id", -1).skip(skip).limit(page_size)
        rows: list[dict] = [doc async for doc in cursor_txn]

        txn_ids = [r["_id"] for r in rows]
        stats: dict = {}
        if txn_ids:
            stats_pipeline = [
                {"$match": {"transaction_id": {"$in": txn_ids}, "status": "active"}},
                {
                    "$group": {
                        "_id": "$transaction_id",
                        "document_count": {"$sum": 1},
                        "latest_activity": {"$max": "$uploaded_at"},
                    }
                },
            ]
            async for s in self.documents.aggregate(stats_pipeline):
                stats[s["_id"]] = {
                    "document_count": int(s.get("document_count", 0)),
                    "latest_activity": s.get("latest_activity"),
                }

        items: list[dict] = []
        for row in rows:
            base = serialize_transaction(row)
            s = stats.get(row["_id"], {})
            base["document_count"] = int(s.get("document_count", 0))
            base["latest_activity"] = s.get("latest_activity") or row.get("updated_at")
            items.append(base)

        return items, total

    async def get_by_id(self, transaction_id: str) -> tuple[dict, list[dict]]:
        try:
            oid = ObjectId(transaction_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found") from exc

        txn = await self.transactions.find_one({"_id": oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")

        cursor = self.documents.find({"transaction_id": oid, "status": "active"})
        raw_docs = [d async for d in cursor]
        _epoch = datetime.min.replace(tzinfo=timezone.utc)
        raw_docs.sort(key=lambda d: d.get("uploaded_at") or _epoch, reverse=True)
        from app.models.document_model import serialize_document

        docs = [serialize_document(d) for d in raw_docs]
        return serialize_transaction(txn), docs
