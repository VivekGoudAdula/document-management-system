from datetime import datetime
from typing import Any

from pydantic import BaseModel


class DocumentOut(BaseModel):
    id: str
    transaction_id: str
    file_name: str
    original_name: str
    file_type: str
    mime_type: str
    file_size: int
    file_path: str
    uploaded_by: str | None = None
    uploaded_at: datetime | None = None
    tags: list[str] = []
    ai_summary: str = ""
    status: str = "active"


class DocumentListResponse(BaseModel):
    success: bool = True
    items: list[dict[str, Any]]
    total: int
    page: int
    page_size: int


class UploadDocumentResponse(BaseModel):
    success: bool = True
    document: dict[str, Any]
