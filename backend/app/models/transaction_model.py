from datetime import datetime, timezone


def build_transaction_document(
    *,
    txn_id: str,
    po_number: str,
    wb_number: str,
    grn_number: str,
    invoice_number: str,
    created_by: str,
) -> dict:
    now = datetime.now(timezone.utc)
    return {
        "txn_id": txn_id,
        "po_number": po_number.strip(),
        "wb_number": wb_number.strip(),
        "grn_number": grn_number.strip(),
        "invoice_number": invoice_number.strip(),
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }


def serialize_transaction(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "txn_id": doc["txn_id"],
        "po_number": doc["po_number"],
        "wb_number": doc["wb_number"],
        "grn_number": doc["grn_number"],
        "invoice_number": doc["invoice_number"],
        "created_by": doc.get("created_by"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }
