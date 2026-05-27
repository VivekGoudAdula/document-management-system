from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.services.audit_service import AuditService

router = APIRouter(prefix="/api/audit", tags=["Audit"])


def _svc() -> AuditService:
    return AuditService(get_database())


def _client_ip(request: Request) -> str | None:
    if request.client:
        return request.client.host
    return None


def _user_agent(request: Request) -> str | None:
    return request.headers.get("user-agent")


@router.get("/dashboard", summary="Audit dashboard metrics and charts")
async def audit_dashboard(
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    data = await _svc().dashboard(user)
    return {"success": True, **data}


@router.get("/logs", summary="Paginated immutable audit log")
async def audit_logs(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    event_type: str | None = None,
    event_category: str | None = None,
    user_id: str | None = None,
    department_id: str | None = None,
    document_type: str | None = None,
    document_id: str | None = None,
    transaction_id: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    sort: str = Query("timestamp_desc", pattern="^(timestamp_desc|timestamp_asc)$"),
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    items, total = await _svc().list_logs(
        user=user,
        page=page,
        page_size=page_size,
        event_type=event_type,
        event_category=event_category,
        user_id=user_id,
        department_id=department_id,
        document_type=document_type,
        document_id=document_id,
        transaction_id=transaction_id,
        status=status,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
    )
    return {"success": True, "items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/logs/{log_id}", summary="Single audit event detail")
async def audit_log_detail(
    log_id: str,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    row = await _svc().get_log_by_id(log_id, user=user)
    return {"success": True, "item": row}


@router.get("/document/{document_id}", summary="Chronological audit timeline for one document")
async def audit_document_timeline(
    document_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    return await _svc().get_document_timeline(document_id=document_id, user=user)


@router.get("/timeline/{transaction_id}", summary="Forensic timeline for procurement or DMS workflow")
async def audit_timeline(
    transaction_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    return await _svc().get_timeline(transaction_id=transaction_id, user=user)


@router.get("/export", summary="Export audit logs as CSV, JSON, or PDF")
async def audit_export(
    request: Request,
    export_fmt: str = Query("csv", alias="format", description="csv, json, or pdf"),
    event_type: str | None = None,
    event_category: str | None = None,
    user_id: str | None = None,
    department_id: str | None = None,
    document_type: str | None = None,
    document_id: str | None = None,
    transaction_id: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    media, filename, body = await _svc().export_logs(
        user=user,
        export_format=export_fmt,
        event_type=event_type,
        event_category=event_category,
        user_id=user_id,
        department_id=department_id,
        document_type=document_type,
        document_id=document_id,
        transaction_id=transaction_id,
        status=status,
        date_from=date_from,
        date_to=date_to,
    )
    return Response(
        content=body,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
