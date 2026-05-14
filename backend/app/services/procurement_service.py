import re
import uuid
from datetime import datetime, timezone
from typing import Any
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.models.procurement_model import (
    PROCUREMENT_DOC_TYPES,
    PROCUREMENT_STATUSES,
    build_procurement_document,
    build_procurement_transaction,
    serialize_procurement_document,
    serialize_procurement_transaction,
)
from app.services.audit_logger import create_audit_log

# Reuse same rules as document uploads
ALLOWED_MIME = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "image/png": "png",
    "image/jpeg": "jpg",
}
EXTENSION_FALLBACK = {
    ".pdf": ("application/pdf", "pdf"),
    ".docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "docx",
    ),
    ".xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "xlsx",
    ),
    ".png": ("image/png", "png"),
    ".jpg": ("image/jpeg", "jpg"),
    ".jpeg": ("image/jpeg", "jpg"),
}


def _sanitize_original_name(name: str) -> str:
    base = Path(name or "upload").name
    if not base or base in (".", ".."):
        base = "upload"
    base = re.sub(r"[^\w.\- ()\[\]]+", "_", base)
    return base[:255] if len(base) > 255 else base


def _mime_and_type(filename: str, content_type: str | None) -> tuple[str, str]:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in ALLOWED_MIME:
        return ct, ALLOWED_MIME[ct]
    suffix = Path(filename).suffix.lower()
    if suffix in EXTENSION_FALLBACK:
        m, t = EXTENSION_FALLBACK[suffix]
        return m, t
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Unsupported file type",
    )


def _resolved_file_path(stored_relative: str) -> Path:
    rel = Path(stored_relative)
    if rel.is_absolute() or ".." in rel.parts:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    full = (settings.upload_root.parent / rel).resolve()
    root = settings.upload_root.resolve()
    try:
        full.relative_to(root)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found") from exc
    return full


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


def _user_oid(user_id: str) -> ObjectId:
    try:
        return ObjectId(user_id)
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user") from exc


def _live_procurement_document_match(extra: dict[str, Any]) -> dict[str, Any]:
    """Visible procurement attachments (not archived/deleted for workspace UI)."""
    return {
        "$and": [
            extra,
            {"status": "active"},
            {
                "$or": [
                    {"lifecycle_status": {"$exists": False}},
                    {"lifecycle_status": {"$in": [None, "", "active", "under_legal_hold"]}},
                ]
            },
        ]
    }


class ProcurementService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.tx = db["procurement_transactions"]
        self.docs = db["procurement_documents"]
        self.audit = db["procurement_audit_log"]

    def _is_admin(self, user: dict) -> bool:
        return user.get("role") == "admin"

    def _employee_procurement_match(self, user: dict) -> dict:
        """Employees see unassigned (open) workspaces or those explicitly assigned to them."""
        uid = _user_oid(user["id"])
        return {
            "$or": [
                {"assigned_employee_ids": {"$exists": False}},
                {"assigned_employee_ids": {"$size": 0}},
                {"assigned_employee_ids": uid},
            ]
        }

    def _can_read_transaction(self, row: dict, user: dict) -> bool:
        if self._is_admin(user):
            return True
        if user.get("role") != "employee":
            return False
        assign = row.get("assigned_employee_ids") or []
        if len(assign) == 0:
            return True
        uid = _user_oid(user["id"])
        return uid in assign

    async def _append_audit(
        self,
        *,
        action: str,
        user_id: str,
        procurement_id: ObjectId | None,
        document_id: ObjectId | None = None,
        meta: dict | None = None,
    ) -> None:
        now = datetime.now(timezone.utc)
        doc: dict = {
            "action": action,
            "user_id": user_id,
            "procurement_transaction_id": procurement_id,
            "document_id": document_id,
            "timestamp": now,
            "meta": meta or {},
        }
        await self.audit.insert_one(doc)

    async def _next_public_txn_id(self) -> str:
        year = datetime.now(timezone.utc).year
        prefix = f"PROC-{year}-"
        cursor = self.tx.find({"transaction_id": {"$regex": f"^{re.escape(prefix)}"}})
        best = 0
        async for row in cursor:
            tid = row.get("transaction_id") or ""
            if not tid.startswith(prefix):
                continue
            tail = tid[len(prefix) :]
            try:
                best = max(best, int(tail))
            except ValueError:
                continue
        return f"{prefix}{best + 1:04d}"

    async def create_transaction(self, payload, user: dict) -> dict:
        role = user.get("role") or ""
        if role not in ("admin", "employee"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

        uid = _user_oid(user["id"])
        cid = user.get("company_id")
        company_oid = ObjectId(cid) if cid else None

        assign: list[ObjectId] = []
        if role == "employee":
            assign = [uid]

        public_id = await self._next_public_txn_id()
        doc = build_procurement_transaction(
            transaction_id=public_id,
            vendor_name=payload.vendor_name,
            po_number=payload.po_number,
            invoice_number=payload.invoice_number,
            grn_number=payload.grn_number,
            wb_number=payload.wb_number,
            status="pending",
            company_id=company_oid,
            created_by=uid,
            assigned_employee_ids=assign,
            workflow_enabled=payload.use_workflow,
        )
        ins = await self.tx.insert_one(doc)
        await self._append_audit(
            action="procurement_transaction_create",
            user_id=user["id"],
            procurement_id=ins.inserted_id,
            meta={"transaction_id": public_id, "use_workflow": payload.use_workflow},
        )
        from app.services.workflow_service import WorkflowService

        if payload.use_workflow:
            try:
                await WorkflowService(self.tx.database).try_auto_start_for_transaction(ins.inserted_id, user)
            except Exception:
                pass
        created = await self.tx.find_one({"_id": ins.inserted_id})
        await create_audit_log(
            self.tx.database,
            event_type="procurement_transaction_created",
            entity_type="procurement_transaction",
            entity_id=str(ins.inserted_id),
            transaction_id=str(ins.inserted_id),
            user=user,
            metadata={"public_id": public_id, "vendor_name": payload.vendor_name, "use_workflow": payload.use_workflow},
        )
        return serialize_procurement_transaction(created)

    async def list_transactions(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        vendor: str | None,
        status: str | None,
        document_type: str | None,
        start_date: str | None,
        end_date: str | None,
        user: dict,
    ) -> tuple[list[dict], int]:
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        skip = (page - 1) * page_size

        if self._is_admin(user):
            match: dict = {}
        else:
            match = self._employee_procurement_match(user)

        if search and search.strip():
            rx = re.escape(search.strip())
            ors = [
                {"transaction_id": {"$regex": rx, "$options": "i"}},
                {"vendor_name": {"$regex": rx, "$options": "i"}},
                {"po_number": {"$regex": rx, "$options": "i"}},
                {"wb_number": {"$regex": rx, "$options": "i"}},
                {"grn_number": {"$regex": rx, "$options": "i"}},
                {"invoice_number": {"$regex": rx, "$options": "i"}},
            ]
            match = {"$and": [match, {"$or": ors}]} if match else {"$or": ors}

        if vendor and vendor.strip():
            vq = {"$regex": re.escape(vendor.strip()), "$options": "i"}
            match = {"$and": [match, {"vendor_name": vq}]} if match else {"vendor_name": vq}

        if status and status.strip() and status.strip() in PROCUREMENT_STATUSES:
            sq = status.strip()
            match = {"$and": [match, {"status": sq}]} if match else {"status": sq}

        if start_date:
            match = (
                {"$and": [match, {"created_at": {"$gte": _parse_day_start(start_date)}}]}
                if match
                else {"created_at": {"$gte": _parse_day_start(start_date)}}
            )
        if end_date:
            match = (
                {"$and": [match, {"created_at": {"$lte": _parse_day_end(end_date)}}]}
                if match
                else {"created_at": {"$lte": _parse_day_end(end_date)}}
            )

        if document_type and document_type.strip().upper() in PROCUREMENT_DOC_TYPES:
            dt = document_type.strip().upper()
            refs = await self.docs.distinct(
                "transaction_ref",
                _live_procurement_document_match({"document_type": dt}),
            )
            type_clause = {"_id": {"$in": refs}}
            match = {"$and": [match, type_clause]} if match else type_clause

        total = await self.tx.count_documents(match)
        cursor = self.tx.find(match).sort("_id", -1).skip(skip).limit(page_size)
        rows = [r async for r in cursor]

        txn_ids = [r["_id"] for r in rows]
        stats: dict = {}
        if txn_ids:
            pipeline = [
                {"$match": _live_procurement_document_match({"transaction_ref": {"$in": txn_ids}})},
                {
                    "$group": {
                        "_id": "$transaction_ref",
                        "document_count": {"$sum": 1},
                        "latest_activity": {"$max": "$uploaded_at"},
                    }
                },
            ]
            async for s in self.docs.aggregate(pipeline):
                stats[s["_id"]] = {
                    "document_count": int(s.get("document_count", 0)),
                    "latest_activity": s.get("latest_activity"),
                }

        items: list[dict] = []
        summaries: dict[str, dict[str, Any]] = {}
        if txn_ids:
            from app.services.workflow_service import WorkflowService

            summaries = await WorkflowService(self.tx.database).workflow_summary_for_transactions(txn_ids)

        for row in rows:
            base = serialize_procurement_transaction(row)
            s = stats.get(row["_id"], {})
            base["document_count"] = int(s.get("document_count", 0))
            base["latest_activity"] = s.get("latest_activity") or row.get("updated_at")
            sm = summaries.get(str(row["_id"]))
            if sm:
                base.update(sm)
            items.append(base)

        return items, total

    async def get_by_id(self, procurement_id: str, user: dict) -> tuple[dict, list[dict], dict[str, list[dict]], dict[str, Any]]:
        try:
            oid = ObjectId(procurement_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found") from exc

        row = await self.tx.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        if not self._can_read_transaction(row, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        cur = self.docs.find(_live_procurement_document_match({"transaction_ref": oid})).sort("_id", -1)
        raw = [d async for d in cur]
        _epoch = datetime.min.replace(tzinfo=timezone.utc)
        raw.sort(key=lambda d: d.get("uploaded_at") or _epoch, reverse=True)
        docs = [serialize_procurement_document(d) for d in raw]
        txn = serialize_procurement_transaction(row)

        by_type: dict[str, list[dict]] = {"PO": [], "GRN": [], "WB": [], "INV": []}
        for d in docs:
            t = d.get("document_type") or "PO"
            if t in by_type:
                by_type[t].append(d)
        from app.services.workflow_service import WorkflowService

        wf = WorkflowService(self.tx.database)
        wf_bundle = await wf.get_history(str(oid), user)
        sm = await wf.workflow_summary_for_transactions([oid])
        if sm.get(str(oid)):
            txn.update(sm[str(oid)])
        return txn, docs, by_type, wf_bundle

    async def update_status(self, procurement_id: str, new_status: str, user: dict) -> dict:
        role = user.get("role") or ""
        if role != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")
        if new_status not in PROCUREMENT_STATUSES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid status")

        try:
            oid = ObjectId(procurement_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found") from exc

        row = await self.tx.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        if not self._can_read_transaction(row, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        now = datetime.now(timezone.utc)
        await self.tx.update_one({"_id": oid}, {"$set": {"status": new_status, "updated_at": now}})
        updated = await self.tx.find_one({"_id": oid})
        await self._append_audit(
            action="procurement_status_update",
            user_id=user["id"],
            procurement_id=oid,
            meta={"status": new_status},
        )
        await create_audit_log(
            self.tx.database,
            event_type="status_changed",
            entity_type="procurement_transaction",
            entity_id=procurement_id,
            transaction_id=procurement_id,
            user=user,
            metadata={"new_status": new_status, "previous_status": row.get("status")},
        )
        return serialize_procurement_transaction(updated)

    async def upload(
        self,
        *,
        transaction_id: str,
        document_type: str,
        file: UploadFile,
        user: dict,
    ) -> dict:
        role = user.get("role") or ""
        if role not in ("admin", "employee"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        dt = document_type.strip().upper()
        if dt not in PROCUREMENT_DOC_TYPES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid document_type")

        try:
            oid = ObjectId(transaction_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid transaction_id") from exc

        row = await self.tx.find_one({"_id": oid})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Procurement transaction not found")

        if not self._can_read_transaction(row, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        original = _sanitize_original_name(file.filename or "document")
        mime, _ftype = _mime_and_type(original, file.content_type)
        data = await file.read()
        size = len(data)
        if size <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")
        if size > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File exceeds maximum size of 25MB",
            )

        ext = Path(original).suffix.lower()
        if not ext:
            ext = ".pdf"
        stored_name = f"{uuid.uuid4().hex}{ext}"
        relative = f"{settings.UPLOAD_DIR}/procurement/{stored_name}"
        dest_dir = settings.upload_root / "procurement"
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / stored_name
        dest.write_bytes(data)

        uid = _user_oid(user["id"])
        doc = build_procurement_document(
            transaction_ref=oid,
            document_type=dt,
            file_name=stored_name,
            original_name=original,
            file_path=relative.replace("\\", "/"),
            file_size=size,
            mime_type=mime,
            uploaded_by=uid,
        )
        ins = await self.docs.insert_one(doc)
        created = await self.docs.find_one({"_id": ins.inserted_id})
        now = datetime.now(timezone.utc)
        await self.tx.update_one({"_id": oid}, {"$set": {"updated_at": now}})
        await self._append_audit(
            action="document_upload",
            user_id=user["id"],
            procurement_id=oid,
            document_id=ins.inserted_id,
            meta={"document_type": dt, "original_name": original},
        )
        from app.services.workflow_service import WorkflowService

        try:
            await WorkflowService(self.tx.database).try_auto_start_for_transaction(oid, user)
        except Exception:
            pass
        await create_audit_log(
            self.tx.database,
            event_type="document_upload",
            entity_type="procurement_document",
            entity_id=str(ins.inserted_id),
            transaction_id=str(oid),
            user=user,
            metadata={
                "document_name": original,
                "document_type": dt,
                "mime_type": mime,
            },
        )
        return serialize_procurement_document(created)

    async def get_raw_document(self, document_id: str, user: dict) -> tuple[dict, Path]:
        try:
            oid = ObjectId(document_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found") from exc

        doc = await self.docs.find_one(_live_procurement_document_match({"_id": oid}))
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        parent = await self.tx.find_one({"_id": doc["transaction_ref"]})
        if parent is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        if not self._can_read_transaction(parent, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        path = _resolved_file_path(doc["file_path"])
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
        return doc, path

    async def delete_document(self, document_id: str, user: dict) -> None:
        role = user.get("role") or ""
        if role != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only administrators may delete documents")

        doc, path = await self.get_raw_document(document_id, user)
        if doc.get("legal_hold"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Document is under legal hold and cannot be deleted",
            )
        await self.docs.update_one(
            {"_id": doc["_id"]},
            {"$set": {"status": "deleted", "lifecycle_status": "deleted", "updated_at": datetime.now(timezone.utc)}},
        )
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass
        now = datetime.now(timezone.utc)
        await self.tx.update_one(
            {"_id": doc["transaction_ref"]},
            {"$set": {"updated_at": now}},
        )
        await self._append_audit(
            action="document_delete",
            user_id=user["id"],
            procurement_id=doc["transaction_ref"],
            document_id=doc["_id"],
            meta={"original_name": doc.get("original_name")},
        )
        await create_audit_log(
            self.tx.database,
            event_type="document_delete",
            entity_type="procurement_document",
            entity_id=str(doc["_id"]),
            transaction_id=str(doc["transaction_ref"]),
            user=user,
            metadata={"document_name": doc.get("original_name"), "document_type": doc.get("document_type")},
        )

    async def list_vendor_names(self, user: dict) -> list[str]:
        if self._is_admin(user):
            q: dict = {}
        elif user.get("role") == "employee":
            q = self._employee_procurement_match(user)
        else:
            return []
        names = await self.tx.distinct("vendor_name", q)
        out = sorted({(n or "").strip() for n in names if (n or "").strip()})
        return out
