"""Enterprise document repository (employees + admins)."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse

from bson import ObjectId
from bson.errors import InvalidId

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.services.audit_logger import create_audit_log
from app.services.dms_config_service import DmsConfigService
from app.services.dms_document_service import DmsDocumentService
from app.services.workflow_service import WorkflowService, _dms_workflow_tid

router = APIRouter(prefix="/api/dms", tags=["DMS Repository"])


def _docs() -> DmsDocumentService:
    return DmsDocumentService(get_database())


def _cfg() -> DmsConfigService:
    return DmsConfigService(get_database())


@router.get("/document-types/{type_id}")
async def get_document_type_schema(type_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    row = await _cfg().get_document_type_public(type_id, user=user)
    return {"success": True, "document_type": row}


@router.get("/documents")
async def list_repository_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    company_id: str | None = None,
    department_id: str | None = None,
    category_id: str | None = None,
    document_type_id: str | None = None,
    workflow_status: str | None = None,
    uploaded_by: str | None = None,
    start_date: str | None = Query(None, description="YYYY-MM-DD"),
    end_date: str | None = Query(None, description="YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items, total = await _docs().list_documents(
        user=user,
        page=page,
        page_size=page_size,
        search=search,
        company_id=company_id,
        department_id=department_id,
        category_id=category_id,
        document_type_id=document_type_id,
        workflow_status=workflow_status,
        uploaded_by=uploaded_by,
        start_date=start_date,
        end_date=end_date,
    )
    return {"success": True, "items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/documents/{document_id}")
async def get_repository_document(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    row = await _docs().get_document(document_id, user=user)
    return {"success": True, "document": row}


@router.get("/documents/{document_id}/workflow")
async def document_workflow_history(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    await _docs().get_document(document_id, user=user)
    try:
        oid = ObjectId(document_id)
    except InvalidId as exc:
        raise HTTPException(status_code=404, detail="Not found") from exc
    key = _dms_workflow_tid(oid)
    return await WorkflowService(get_database()).get_history(key, user)


@router.post("/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_repository_document(
    company_id: str = Form(...),
    department_id: str = Form(...),
    category_id: str = Form(...),
    document_type_id: str = Form(...),
    title: str = Form(""),
    description: str = Form(""),
    metadata_values: str = Form("{}"),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    row = await _docs().upload(
        user=user,
        company_id=company_id,
        department_id=department_id,
        category_id=category_id,
        document_type_id=document_type_id,
        title=title,
        description=description,
        metadata_values=metadata_values,
        file=file,
    )
    return {"success": True, "document": row}


@router.get("/documents/{document_id}/preview", response_class=FileResponse)
async def preview_repository_document(
    document_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc, path = await _docs().get_raw_document(document_id, user=user)
    ip = request.client.host if request.client else None
    await create_audit_log(
        get_database(),
        event_type="document_preview",
        entity_type="dms_document",
        entity_id=document_id,
        transaction_id=None,
        user=user,
        metadata={"document_name": doc.get("original_name"), "ip_address": ip},
    )
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="inline",
    )


@router.get("/documents/{document_id}/download", response_class=FileResponse)
async def download_repository_document(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    doc, path = await _docs().get_raw_document(document_id, user=user)
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="attachment",
    )


@router.delete("/documents/{document_id}")
async def delete_repository_document(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    await _docs().delete_document(document_id, user=user)
    return {"success": True, "message": "Document deleted"}
