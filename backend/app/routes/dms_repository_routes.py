"""Enterprise document repository (employees + admins)."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse

from bson import ObjectId
from bson.errors import InvalidId

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.core.audit_constants import dms_workflow_transaction_id
from app.services.audit_service import AuditService
from app.services.dms_config_service import DmsConfigService
from app.services.dms_document_service import DmsDocumentService
import json

from app.schemas.dms_schema import DocumentShareRequest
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


@router.get("/departments")
async def list_accessible_departments(current_user: dict = Depends(get_current_user)):
    """Departments the signed-in user may browse (respects access_scope)."""
    user = serialize_user(current_user)
    items = await _cfg().list_accessible_departments(user=user)
    return {"success": True, "items": items}


@router.get("/categories")
async def list_workspace_categories(
    department_id: str = Query(..., min_length=1),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items = await _cfg().list_categories_workspace(department_id=department_id, user=user)
    return {"success": True, "items": items}


@router.get("/document-types")
async def list_workspace_document_types(
    department_id: str = Query(..., min_length=1),
    category_id: str | None = Query(None),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items = await _cfg().list_document_types_workspace(
        department_id=department_id,
        category_id=category_id,
        user=user,
    )
    return {"success": True, "items": items}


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


@router.post("/documents/{document_id}/start-workflow")
async def start_document_workflow(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    row = await _docs().start_workflow_for_document(document_id, user=user)
    return {"success": True, "document": row}


@router.put("/documents/{document_id}")
async def edit_repository_document(
    document_id: str,
    title: str = Form(""),
    description: str = Form(""),
    tags: str = Form("[]"),
    category_id: str | None = Form(default=None),
    document_type_id: str | None = Form(default=None),
    metadata_values: str = Form("{}"),
    file: UploadFile | None = File(default=None),
    current_user: dict = Depends(get_current_user),
):
    """Update metadata and optionally replace the stored file (new version)."""
    try:
        meta = json.loads(metadata_values or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="metadata_values must be JSON") from exc
    if not isinstance(meta, dict):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="metadata_values must be a JSON object")

    tags_list: list[str]
    raw_tags = (tags or "").strip()
    if raw_tags.startswith("["):
        try:
            parsed = json.loads(raw_tags)
            tags_list = [str(t).strip() for t in parsed if str(t).strip()] if isinstance(parsed, list) else []
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tags must be JSON array") from exc
    else:
        tags_list = [t.strip() for t in raw_tags.split(",") if t.strip()]

    payload: dict = {
        "title": title,
        "description": description,
        "tags": tags_list,
        "metadata_values": meta,
    }
    if category_id and str(category_id).strip():
        payload["category_id"] = str(category_id).strip()
    if document_type_id and str(document_type_id).strip():
        payload["document_type_id"] = str(document_type_id).strip()

    actor = serialize_user(current_user)
    doc = await _docs().edit_document(document_id, actor=actor, payload=payload, file=file)
    return {"success": True, "document": doc}


@router.post("/documents/{document_id}/share")
async def share_repository_document(
    document_id: str,
    payload: DocumentShareRequest,
    current_user: dict = Depends(get_current_user),
):
    actor = serialize_user(current_user)
    await _docs().share_document(document_id, actor=actor, payload=payload.model_dump(exclude_none=True))
    return {"success": True, "message": "Document shared"}


@router.post("/documents/upload", status_code=status.HTTP_201_CREATED)
async def upload_repository_document(
    company_id: str | None = Form(default=None),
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
    ua = request.headers.get("user-agent")
    await AuditService.log_event(
        get_database(),
        event_type="document_previewed",
        performed_by=user,
        company_id=doc.get("company_id"),
        department_id=doc.get("department_id"),
        document_id=document_id,
        document_type_id=str(doc.get("document_type_id") or ""),
        entity_type="document",
        entity_id=document_id,
        transaction_id=dms_workflow_transaction_id(document_id),
        target_entity={
            "entity_type": "document",
            "entity_id": document_id,
            "entity_name": doc.get("title") or doc.get("original_name"),
        },
        metadata={"document_name": doc.get("original_name")},
        message="Document previewed",
        client_ip=ip,
        user_agent=ua,
    )
    return FileResponse(
        path,
        media_type=doc.get("mime_type") or "application/octet-stream",
        filename=doc["original_name"],
        content_disposition_type="inline",
    )


@router.get("/documents/{document_id}/download", response_class=FileResponse)
async def download_repository_document(
    document_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    doc, path = await _docs().get_raw_document(document_id, user=user)
    ip = request.client.host if request.client else None
    await AuditService.log_event(
        get_database(),
        event_type="document_downloaded",
        performed_by=user,
        company_id=doc.get("company_id"),
        department_id=doc.get("department_id"),
        document_id=document_id,
        document_type_id=str(doc.get("document_type_id") or ""),
        entity_type="document",
        entity_id=document_id,
        transaction_id=dms_workflow_transaction_id(document_id),
        target_entity={
            "entity_type": "document",
            "entity_id": document_id,
            "entity_name": doc.get("title") or doc.get("original_name"),
        },
        metadata={"file_name": doc.get("original_name"), "file_size": doc.get("file_size")},
        message="Document downloaded",
        client_ip=ip,
        user_agent=request.headers.get("user-agent"),
    )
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
