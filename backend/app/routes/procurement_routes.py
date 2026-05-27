from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.core.database import get_database
from app.models.user_model import serialize_user
from app.schemas.procurement_schema import (
    CreateProcurementTransactionRequest,
    CreateProcurementTransactionResponse,
    MessageResponse,
    ProcurementDetailResponse,
    ProcurementTransactionListResponse,
    ProcurementTransactionOut,
    UpdateProcurementStatusRequest,
    UploadProcurementDocumentResponse,
)
from app.services.procurement_service import ProcurementService
from app.services.audit_service import AuditService

router = APIRouter(prefix="/api/procurement", tags=["Procurement"])


def _service() -> ProcurementService:
    return ProcurementService(get_database())


@router.get("/vendors", summary="Distinct vendor names for filters")
async def list_vendors(current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    items = await _service().list_vendor_names(user)
    return {"success": True, "items": items}


@router.post(
    "",
    response_model=CreateProcurementTransactionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create procurement transaction workspace",
)
async def create_procurement(
    payload: CreateProcurementTransactionRequest,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    txn = await _service().create_transaction(payload, user)
    return {"success": True, "transaction": txn}


@router.get(
    "",
    response_model=ProcurementTransactionListResponse,
    summary="List procurement transactions",
)
async def list_procurement(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    vendor: str | None = None,
    status: str | None = None,
    document_type: str | None = Query(None, description="PO, GRN, WB, INV"),
    start_date: str | None = Query(None, description="YYYY-MM-DD"),
    end_date: str | None = Query(None, description="YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items, total = await _service().list_transactions(
        page=page,
        page_size=page_size,
        search=search,
        vendor=vendor,
        status=status,
        document_type=document_type,
        start_date=start_date,
        end_date=end_date,
        user=user,
    )
    return {
        "success": True,
        "items": [ProcurementTransactionOut.model_validate(i) for i in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post(
    "/upload",
    response_model=UploadProcurementDocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload procurement document",
)
async def upload_procurement_document(
    transaction_id: str = Form(...),
    document_type: str = Form(..., description="PO, GRN, WB, INV"),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc = await _service().upload(transaction_id=transaction_id, document_type=document_type, file=file, user=user)
    return {"success": True, "document": doc}


@router.get(
    "/documents/{document_id}/preview",
    summary="Preview procurement document",
    response_class=FileResponse,
)
async def preview_procurement_document(
    document_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc, path = await _service().get_raw_document(document_id, user)
    ip = request.client.host if request.client else None
    await AuditService.log_event(
        get_database(),
        event_type="document_previewed",
        performed_by=user,
        document_id=document_id,
        entity_type="procurement_document",
        entity_id=document_id,
        transaction_id=str(doc["transaction_ref"]),
        target_entity={
            "entity_type": "document",
            "entity_id": document_id,
            "entity_name": doc.get("original_name"),
        },
        metadata={"document_name": doc.get("original_name"), "document_type": doc.get("document_type")},
        message="Document previewed",
        client_ip=ip,
        user_agent=request.headers.get("user-agent"),
    )
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="inline",
    )


@router.get(
    "/documents/{document_id}/download",
    summary="Download procurement document",
    response_class=FileResponse,
)
async def download_procurement_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc, path = await _service().get_raw_document(document_id, user)
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="attachment",
    )


@router.delete(
    "/documents/{document_id}",
    response_model=MessageResponse,
    summary="Delete procurement document",
)
async def delete_procurement_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    await _service().delete_document(document_id, user)
    return {"success": True, "message": "Document deleted"}


@router.patch(
    "/{procurement_id}",
    response_model=CreateProcurementTransactionResponse,
    summary="Update procurement transaction (status)",
)
async def patch_procurement(
    procurement_id: str,
    payload: UpdateProcurementStatusRequest,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    txn = await _service().update_status(procurement_id, payload.status, user)
    return {"success": True, "transaction": txn}


@router.get(
    "/{procurement_id}",
    response_model=ProcurementDetailResponse,
    summary="Get procurement transaction with documents",
)
async def get_procurement(
    procurement_id: str,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    txn, docs, by_type, workflow = await _service().get_by_id(procurement_id, user)
    return {"success": True, "transaction": txn, "documents": docs, "documents_by_type": by_type, "workflow": workflow}
