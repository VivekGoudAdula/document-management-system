from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from app.models.document import Document
from app.schemas.document import DocumentResponse, DocumentUpdateRequest
from app.services.document_service import DocumentService, get_document_service
from app.utils.auth import get_current_user


router = APIRouter(prefix="/documents", tags=["documents"])


def _to_response(doc: Document) -> DocumentResponse:
    return DocumentResponse(
        id=str(doc.id),
        title=doc.title,
        filename=doc.filename,
        filepath=doc.filepath,
        file_type=doc.file_type,
        file_size=doc.file_size,
        uploaded_by=doc.uploaded_by,
        tags=doc.tags,
        created_at=doc.created_at.isoformat(),
        txn_id=doc.txn_id,
        po_number=doc.po_number,
        wb_number=doc.wb_number,
        grn_number=doc.grn_number,
        invoice_number=doc.invoice_number,
        latest_activity=doc.latest_activity,
        document_count=doc.document_count,
    )


@router.post("/upload", response_model=DocumentResponse)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Query(default=None),
    tags: str | None = Query(default=None, description="Comma-separated tags"),
    user=Depends(get_current_user),
    svc: DocumentService = Depends(get_document_service),
):
    tag_list = [t.strip() for t in (tags or "").split(",") if t.strip()]
    doc = await svc.save_upload(file=file, uploaded_by=str(user.id), title=title, tags=tag_list)
    return _to_response(doc)


@router.get("", response_model=list[DocumentResponse])
async def list_documents(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    user=Depends(get_current_user),
):
    skip = (page - 1) * limit
    docs = (
        await Document.find(Document.uploaded_by == str(user.id))
        .sort(-Document.created_at)
        .skip(skip)
        .limit(limit)
        .to_list()
    )
    return [_to_response(d) for d in docs]


@router.get("/search", response_model=list[DocumentResponse])
async def search_documents(
    q: str = Query(min_length=1),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    user=Depends(get_current_user),
):
    skip = (page - 1) * limit
    query = {
        "$and": [
            {"uploaded_by": str(user.id)},
            {
                "$or": [
                    {"title": {"$regex": q, "$options": "i"}},
                    {"filename": {"$regex": q, "$options": "i"}},
                    {"tags": {"$regex": q, "$options": "i"}},
                ]
            },
        ]
    }
    docs = await Document.find(query).sort(-Document.created_at).skip(skip).limit(limit).to_list()
    return [_to_response(d) for d in docs]


@router.get("/{doc_id}", response_model=DocumentResponse)
async def get_document(doc_id: str, user=Depends(get_current_user)):
    doc = await Document.get(doc_id)
    if not doc or (doc.uploaded_by != str(user.id) and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Document not found")
    return _to_response(doc)


@router.patch("/{doc_id}", response_model=DocumentResponse)
async def update_document(doc_id: str, payload: DocumentUpdateRequest, user=Depends(get_current_user)):
    doc = await Document.get(doc_id)
    if not doc or (doc.uploaded_by != str(user.id) and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Document not found")

    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(doc, k, v)
    doc.latest_activity = "Updated"
    await doc.save()
    return _to_response(doc)


@router.get("/download/{doc_id}")
async def download_document(doc_id: str, user=Depends(get_current_user)):
    # For MVP, frontend can use `filepath` with static serving, but this route exists for direct download.
    doc = await Document.get(doc_id)
    if not doc or (doc.uploaded_by != str(user.id) and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Document not found")
    return {"url": f"/{doc.filepath}"}


@router.delete("/{doc_id}")
async def delete_document(
    doc_id: str,
    user=Depends(get_current_user),
    svc: DocumentService = Depends(get_document_service),
):
    doc = await Document.get(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.uploaded_by != str(user.id) and user.role != "admin":
        raise HTTPException(status_code=403, detail="Not allowed")
    await svc.delete_document(doc=doc)
    return {"ok": True}

