from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.schemas.document_schema import DocumentListResponse, UploadDocumentResponse
from app.services.document_service import DocumentService

router = APIRouter(prefix="/api/documents", tags=["Documents"])


def _service() -> DocumentService:
    return DocumentService(get_database())


@router.post(
    "/upload",
    response_model=UploadDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a document to a transaction",
)
async def upload_document(
    transaction_id: str = Form(...),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc = await _service().upload(transaction_id=transaction_id, file=file, user_id=user["id"])
    return {"success": True, "document": doc}


@router.get(
    "",
    response_model=DocumentListResponse,
    summary="List documents",
)
async def list_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    file_type: str | None = Query(None, description="pdf, docx, xlsx, png, jpg"),
    transaction_id: str | None = None,
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    items, total = await _service().list_documents(
        page=page,
        page_size=page_size,
        search=search,
        file_type=file_type,
        transaction_id=transaction_id,
    )
    return {
        "success": True,
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get(
    "/{document_id}/preview",
    summary="Stream document for inline preview",
    response_class=FileResponse,
)
async def preview_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    doc, path = await _service().get_raw(document_id)
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="inline",
    )


@router.get(
    "/{document_id}/download",
    summary="Download document",
    response_class=FileResponse,
)
async def download_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    doc, path = await _service().get_raw(document_id)
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="attachment",
    )


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete document and stored file",
)
async def delete_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    await _service().delete(document_id)
    return {"success": True, "message": "Document deleted"}
