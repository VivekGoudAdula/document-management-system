from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

ProcurementStatus = Literal["pending", "under_review", "approved", "rejected", "completed"]
ProcurementDocType = Literal["PO", "GRN", "WB", "INV"]


class CreateProcurementTransactionRequest(BaseModel):
    vendor_name: str = Field(..., min_length=1, max_length=200)
    po_number: str = Field(..., min_length=1, max_length=128)
    invoice_number: str = Field(..., min_length=1, max_length=128)
    grn_number: str = Field(..., min_length=1, max_length=128)
    wb_number: str = Field(..., min_length=1, max_length=128)
    use_workflow: bool = Field(
        default=True,
        description="If true, auto-start the active approval workflow when the transaction is created or when documents are uploaded.",
    )


class UpdateProcurementStatusRequest(BaseModel):
    status: ProcurementStatus


class ProcurementTransactionOut(BaseModel):
    id: str
    transaction_id: str
    vendor_name: str
    po_number: str
    invoice_number: str
    grn_number: str
    wb_number: str
    workflow_enabled: bool = True
    status: str
    company_id: str | None = None
    created_by: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    document_count: int = 0
    latest_activity: datetime | None = None
    workflow_instance_id: str | None = None
    workflow_status: str | None = None
    workflow_stage: str | None = None


class ProcurementTransactionListResponse(BaseModel):
    success: bool = True
    items: list[ProcurementTransactionOut]
    total: int
    page: int
    page_size: int


class ProcurementDocumentOut(BaseModel):
    id: str
    transaction_ref: str
    document_type: str
    file_name: str
    original_name: str
    file_path: str
    file_size: int
    mime_type: str
    uploaded_by: str | None = None
    uploaded_at: datetime | None = None
    version: int = 1
    status: str = "active"
    ai_processed: bool = False


class ProcurementDetailResponse(BaseModel):
    success: bool = True
    transaction: dict[str, Any]
    documents: list[dict[str, Any]]
    documents_by_type: dict[str, list[dict[str, Any]]]
    workflow: dict[str, Any] | None = None


class CreateProcurementTransactionResponse(BaseModel):
    success: bool = True
    transaction: dict[str, Any]


class UploadProcurementDocumentResponse(BaseModel):
    success: bool = True
    document: dict[str, Any]


class MessageResponse(BaseModel):
    success: bool = True
    message: str
