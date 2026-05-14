import re
import uuid
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.models.document_model import build_document_document, serialize_document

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


class DocumentService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.documents = db["transaction_documents"]
        self.transactions = db["transactions"]

    async def upload(
        self,
        *,
        transaction_id: str,
        file: UploadFile,
        user_id: str,
    ) -> dict:
        try:
            txn_oid = ObjectId(transaction_id)
        except InvalidId as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid transaction_id",
            ) from exc

        txn = await self.transactions.find_one({"_id": txn_oid})
        if txn is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")

        original = _sanitize_original_name(file.filename or "document")
        mime, ftype = _mime_and_type(original, file.content_type)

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
            ext = f".{ftype}" if ftype != "jpg" else ".jpg"
        stored_name = f"{uuid.uuid4().hex}{ext}"
        relative = f"{settings.UPLOAD_DIR}/{stored_name}"
        dest = settings.upload_root / stored_name
        dest.write_bytes(data)

        doc = build_document_document(
            transaction_id=txn_oid,
            file_name=stored_name,
            original_name=original,
            file_type=ftype,
            mime_type=mime,
            file_size=size,
            file_path=relative.replace("\\", "/"),
            uploaded_by=user_id,
        )
        ins = await self.documents.insert_one(doc)
        created = await self.documents.find_one({"_id": ins.inserted_id})
        await self.transactions.update_one(
            {"_id": txn_oid},
            {"$set": {"updated_at": created["uploaded_at"]}},
        )
        return serialize_document(created)

    async def list_documents(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        file_type: str | None,
        transaction_id: str | None,
    ) -> tuple[list[dict], int]:
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        skip = (page - 1) * page_size

        match: dict = {"status": "active"}
        if file_type and file_type.strip():
            match["file_type"] = file_type.strip().lower()
        if transaction_id:
            try:
                match["transaction_id"] = ObjectId(transaction_id)
            except InvalidId as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid transaction_id",
                ) from exc
        if search and search.strip():
            rx = re.escape(search.strip())
            match["$or"] = [
                {"original_name": {"$regex": rx, "$options": "i"}},
                {"tags": {"$regex": rx, "$options": "i"}},
            ]

        total = await self.documents.count_documents(match)
        # Cosmos: order-by on `uploaded_at` may be excluded from indexing policy.
        cursor = self.documents.find(match).sort("_id", -1).skip(skip).limit(page_size)
        items = [serialize_document(d) async for d in cursor]
        return items, total

    async def get_raw(self, document_id: str) -> tuple[dict, Path]:
        try:
            oid = ObjectId(document_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found") from exc

        doc = await self.documents.find_one({"_id": oid, "status": "active"})
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        path = _resolved_file_path(doc["file_path"])
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
        return doc, path

    async def delete(self, document_id: str) -> None:
        doc, path = await self.get_raw(document_id)
        await self.documents.delete_one({"_id": doc["_id"]})
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass
