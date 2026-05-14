from datetime import datetime, timezone


def build_document_document(
    *,
    transaction_id,
    file_name: str,
    original_name: str,
    file_type: str,
    mime_type: str,
    file_size: int,
    file_path: str,
    uploaded_by: str,
    tags: list | None = None,
    ai_summary: str = "",
    status: str = "active",
) -> dict:
    now = datetime.now(timezone.utc)
    return {
        "transaction_id": transaction_id,
        "file_name": file_name,
        "original_name": original_name,
        "file_type": file_type,
        "mime_type": mime_type,
        "file_size": file_size,
        "file_path": file_path,
        "uploaded_by": uploaded_by,
        "uploaded_at": now,
        "tags": tags or [],
        "ai_summary": ai_summary,
        "status": status,
    }


def serialize_document(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "transaction_id": str(doc["transaction_id"]),
        "file_name": doc["file_name"],
        "original_name": doc["original_name"],
        "file_type": doc["file_type"],
        "mime_type": doc.get("mime_type", ""),
        "file_size": doc["file_size"],
        "file_path": doc["file_path"],
        "uploaded_by": doc.get("uploaded_by"),
        "uploaded_at": doc.get("uploaded_at"),
        "tags": doc.get("tags") or [],
        "ai_summary": doc.get("ai_summary") or "",
        "status": doc.get("status", "active"),
    }
