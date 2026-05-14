from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

PROCUREMENT_STATUSES = frozenset({"pending", "under_review", "approved", "rejected", "completed"})
PROCUREMENT_DOC_TYPES = frozenset({"PO", "GRN", "WB", "INV"})


def build_procurement_transaction(
    *,
    transaction_id: str,
    vendor_name: str,
    po_number: str,
    invoice_number: str,
    grn_number: str,
    wb_number: str,
    status: str,
    company_id: ObjectId | None,
    created_by: ObjectId,
    assigned_employee_ids: list[ObjectId] | None = None,
    workflow_enabled: bool = True,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    assign = list(assigned_employee_ids or [])
    return {
        "transaction_id": transaction_id,
        "vendor_name": vendor_name.strip(),
        "po_number": po_number.strip(),
        "invoice_number": invoice_number.strip(),
        "grn_number": grn_number.strip(),
        "wb_number": wb_number.strip(),
        "workflow_enabled": bool(workflow_enabled),
        "status": status if status in PROCUREMENT_STATUSES else "pending",
        "company_id": company_id,
        "assigned_employee_ids": assign,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }


def serialize_procurement_transaction(doc: dict[str, Any]) -> dict[str, Any]:
    cid = doc.get("company_id")
    cb = doc.get("created_by")
    return {
        "id": str(doc["_id"]),
        "transaction_id": doc.get("transaction_id") or "",
        "vendor_name": doc.get("vendor_name") or "",
        "po_number": doc.get("po_number") or "",
        "invoice_number": doc.get("invoice_number") or "",
        "grn_number": doc.get("grn_number") or "",
        "wb_number": doc.get("wb_number") or "",
        "workflow_enabled": doc.get("workflow_enabled") is not False,
        "status": doc.get("status") or "pending",
        "company_id": str(cid) if cid is not None else None,
        "assigned_employee_ids": [str(x) for x in (doc.get("assigned_employee_ids") or []) if x],
        "created_by": str(cb) if cb is not None else None,
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def build_procurement_document(
    *,
    transaction_ref: ObjectId,
    document_type: str,
    file_name: str,
    original_name: str,
    file_path: str,
    file_size: int,
    mime_type: str,
    uploaded_by: ObjectId,
    version: int = 1,
    ai_processed: bool = False,
    status: str = "active",
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    dt = document_type.upper().strip()
    if dt not in PROCUREMENT_DOC_TYPES:
        dt = "PO"
    return {
        "transaction_ref": transaction_ref,
        "document_type": dt,
        "file_name": file_name,
        "original_name": original_name,
        "file_path": file_path,
        "file_size": file_size,
        "mime_type": mime_type,
        "uploaded_by": uploaded_by,
        "uploaded_at": now,
        "version": version,
        "status": status,
        "ai_processed": ai_processed,
        "lifecycle_status": "active",
        "legal_hold": False,
    }


def serialize_procurement_document(doc: dict[str, Any]) -> dict[str, Any]:
    tr = doc.get("transaction_ref")
    ub = doc.get("uploaded_by")
    return {
        "id": str(doc["_id"]),
        "transaction_ref": str(tr) if tr is not None else "",
        "document_type": doc.get("document_type") or "PO",
        "file_name": doc.get("file_name") or "",
        "original_name": doc.get("original_name") or "",
        "file_path": doc.get("file_path") or "",
        "file_size": int(doc.get("file_size") or 0),
        "mime_type": doc.get("mime_type") or "",
        "uploaded_by": str(ub) if ub is not None else None,
        "uploaded_at": doc.get("uploaded_at"),
        "version": int(doc.get("version") or 1),
        "status": doc.get("status") or "active",
        "ai_processed": bool(doc.get("ai_processed", False)),
        "lifecycle_status": doc.get("lifecycle_status") or "active",
        "legal_hold": bool(doc.get("legal_hold", False)),
        "archived_at": doc.get("archived_at"),
    }
