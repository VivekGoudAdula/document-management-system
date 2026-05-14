from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class CreateTransactionRequest(BaseModel):
    po_number: str = Field(..., min_length=1, max_length=128)
    wb_number: str = Field(..., min_length=1, max_length=128)
    grn_number: str = Field(..., min_length=1, max_length=128)
    invoice_number: str = Field(..., min_length=1, max_length=128)


class TransactionOut(BaseModel):
    id: str
    txn_id: str
    po_number: str
    wb_number: str
    grn_number: str
    invoice_number: str
    created_by: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    document_count: int = 0
    latest_activity: datetime | None = None


class TransactionListResponse(BaseModel):
    success: bool = True
    items: list[TransactionOut]
    total: int
    page: int
    page_size: int


class TransactionDetailResponse(BaseModel):
    success: bool = True
    transaction: dict[str, Any]
    documents: list[dict[str, Any]]


class CreateTransactionResponse(BaseModel):
    success: bool = True
    transaction: dict[str, Any]
