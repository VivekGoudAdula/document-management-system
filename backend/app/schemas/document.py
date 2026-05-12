from __future__ import annotations

from pydantic import BaseModel, Field


class DocumentResponse(BaseModel):
    id: str
    title: str
    filename: str
    filepath: str
    file_type: str
    file_size: int
    uploaded_by: str
    tags: list[str]
    created_at: str

    # UI fields
    txn_id: str
    po_number: str | None = None
    wb_number: str | None = None
    grn_number: str | None = None
    invoice_number: str | None = None
    latest_activity: str
    document_count: int


class DocumentUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    tags: list[str] | None = None
    po_number: str | None = None
    wb_number: str | None = None
    grn_number: str | None = None
    invoice_number: str | None = None

