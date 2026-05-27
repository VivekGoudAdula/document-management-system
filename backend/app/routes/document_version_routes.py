"""Document version history — upload, restore, preview, download."""

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.services.audit_service import AuditService
from app.services.document_version_service import DocumentVersionService

router = APIRouter(prefix="/api/dms", tags=["DMS Versions"])


def _versions() -> DocumentVersionService:
    return DocumentVersionService(get_database())


@router.get("/documents/{document_id}/versions")
async def list_document_versions(document_id: str, current_user: dict = Depends(get_current_user)):
    user = serialize_user(current_user)
    items = await _versions().list_versions(document_id, user)
    return {"success": True, "items": items}


@router.post("/documents/{document_id}/versions", status_code=status.HTTP_201_CREATED)
async def upload_document_version(
    document_id: str,
    change_summary: str = Form(""),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    row = await _versions().upload_new_version(
        document_id,
        user=user,
        file=file,
        change_summary=change_summary,
    )
    return {"success": True, "version": row}


@router.post("/documents/{document_id}/versions/{version_id}/restore")
async def restore_document_version(
    document_id: str,
    version_id: str,
    change_summary: str = Form(""),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    row = await _versions().restore_version(
        document_id,
        version_id,
        user=user,
        change_summary=change_summary or None,
    )
    return {"success": True, "version": row}


@router.get("/documents/{document_id}/versions/{version_id}/preview", response_class=FileResponse)
async def preview_document_version(
    document_id: str,
    version_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    master, ver, path = await _versions().get_version_file(document_id, version_id, user)
    ip = request.client.host if request.client else None
    await AuditService.log_event(
        get_database(),
        event_type="document_version_previewed",
        performed_by=user,
        company_id=master.get("company_id"),
        department_id=master.get("department_id"),
        document_id=document_id,
        metadata={"version_id": version_id, "version_number": ver.get("version_number")},
        message=f"Previewed version {ver.get('version_number')}",
        client_ip=ip,
        user_agent=request.headers.get("user-agent"),
    )
    return FileResponse(
        path,
        media_type=ver.get("mime_type") or "application/octet-stream",
        filename=ver.get("original_file_name") or "document",
        content_disposition_type="inline",
    )


@router.get("/documents/{document_id}/versions/{version_id}/download", response_class=FileResponse)
async def download_document_version(
    document_id: str,
    version_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    master, ver, path = await _versions().get_version_file(document_id, version_id, user)
    ip = request.client.host if request.client else None
    await AuditService.log_event(
        get_database(),
        event_type="document_version_downloaded",
        performed_by=user,
        company_id=master.get("company_id"),
        department_id=master.get("department_id"),
        document_id=document_id,
        metadata={"version_id": version_id, "version_number": ver.get("version_number")},
        message=f"Downloaded version {ver.get('version_number')}",
        client_ip=ip,
        user_agent=request.headers.get("user-agent"),
    )
    return FileResponse(
        path,
        media_type=ver.get("mime_type") or "application/octet-stream",
        filename=ver.get("original_file_name") or "document",
        content_disposition_type="attachment",
    )
