from __future__ import annotations

import uuid
from datetime import datetime, timezone

from beanie import Document, Indexed
from pydantic import Field


def utcnow() -> datetime:
    return datetime.now(tz=timezone.utc)


class Document(Document):
    title: str = Field(default="", max_length=300)
    filename: Indexed(str)
    filepath: str
    file_type: str = Field(default="")
    file_size: int = 0
    uploaded_by: str = Field(description="User id (string)")
    tags: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utcnow)

    # UI/table support (dummy if absent)
    txn_id: str = Field(default_factory=lambda: f"TXN-{uuid.uuid4().hex[:8].upper()}")
    po_number: str | None = None
    wb_number: str | None = None
    grn_number: str | None = None
    invoice_number: str | None = None
    latest_activity: str = Field(default="Uploaded")
    document_count: int = 1

    class Settings:
        name = "documents"
        indexes = [
            [("created_at", -1)],
            [("filename", 1)],
            [("uploaded_by", 1), ("created_at", -1)],
        ]

