from __future__ import annotations

import os
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.models.document import Document


ALLOWED_MIME = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",  # docx
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",  # xlsx
    "image/png",
    "image/jpeg",
    "image/webp",
}


class DocumentService:
    def _upload_dir(self) -> Path:
        settings = get_settings()
        base = Path(settings.UPLOAD_DIR)
        base.mkdir(parents=True, exist_ok=True)
        return base

    def _validate(self, file: UploadFile, size_bytes: int) -> None:
        settings = get_settings()
        if file.content_type not in ALLOWED_MIME:
            raise HTTPException(status_code=400, detail="Unsupported file type")
        if size_bytes > settings.MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(status_code=413, detail="File too large")

    async def save_upload(self, *, file: UploadFile, uploaded_by: str, title: str | None, tags: list[str]):
        content = await file.read()
        size_bytes = len(content)
        self._validate(file, size_bytes)

        ext = Path(file.filename or "").suffix.lower()
        unique_name = f"{uuid.uuid4().hex}{ext}"
        dst = self._upload_dir() / unique_name
        dst.write_bytes(content)

        doc = Document(
            title=title or Path(file.filename or "").stem,
            filename=file.filename or unique_name,
            filepath=f"uploads/{unique_name}",
            file_type=file.content_type or "",
            file_size=size_bytes,
            uploaded_by=uploaded_by,
            tags=tags,
            latest_activity="Uploaded",
            document_count=1,
        )
        await doc.insert()
        return doc

    async def delete_document(self, *, doc: Document) -> None:
        # delete file then db record
        rel = doc.filepath.replace("\\", "/")
        # expecting "uploads/<name>"
        name = rel.split("/")[-1]
        file_path = self._upload_dir() / name
        try:
            if file_path.exists():
                file_path.unlink()
        except OSError:
            # If file deletion fails, do not block DB cleanup for MVP
            pass
        await doc.delete()


def get_document_service() -> DocumentService:
    return DocumentService()

