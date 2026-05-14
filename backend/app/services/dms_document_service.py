"""Enterprise document repository: list, upload, preview, detail, delete."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.models.enterprise_document_model import build_repository_document_doc, serialize_repository_document
from app.services.audit_logger import create_audit_log
from app.services.dms_access_service import DmsAccessService
from app.models.user_model import serialize_user

ALLOWED_MIME = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "image/png": "png",
    "image/jpeg": "jpg",
}
EXTENSION_FALLBACK = {
    ".pdf": ("application/pdf", "pdf"),
    ".docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "docx",
    ),
    ".xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "xlsx",
    ),
    ".png": ("image/png", "png"),
    ".jpg": ("image/jpeg", "jpg"),
    ".jpeg": ("image/jpeg", "jpg"),
}


def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value.strip())
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {label}") from exc


def _sanitize_original_name(name: str) -> str:
    base = Path(name or "upload").name
    if not base or base in (".", ".."):
        base = "upload"
    base = re.sub(r"[^\w.\- ()\[\]]+", "_", base)
    return base[:255] if len(base) > 255 else base


def _mime_and_type(filename: str, content_type: str | None) -> tuple[str, str]:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in ALLOWED_MIME:
        return ct, ALLOWED_MIME[ct]
    suffix = Path(filename).suffix.lower()
    if suffix in EXTENSION_FALLBACK:
        m, t = EXTENSION_FALLBACK[suffix]
        return m, t
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported file type")


def _resolved_file_path(stored_relative: str) -> Path:
    raw = (stored_relative or "").strip().replace("\\", "/")
    if not raw or ".." in raw.split("/"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    rel = Path(raw)
    if rel.is_absolute():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    upload_dir_name = Path(settings.UPLOAD_DIR.replace("\\", "/")).name
    parts = rel.parts
    if parts and parts[0] == upload_dir_name:
        sub = Path(*parts[1:]) if len(parts) > 1 else Path()
        full = (settings.upload_root / sub).resolve()
    else:
        # Paths like "repository/uuid.pdf" or "procurement/uuid.pdf" stored under upload root
        full = (settings.upload_root / rel).resolve()
    root = settings.upload_root.resolve()
    try:
        full.relative_to(root)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found") from exc
    return full


def _parse_metadata_values(raw: str | dict[str, Any]) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="metadata_values must be JSON") from exc


def _validate_metadata(schema: list[dict[str, Any]], values: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for field in schema:
        name = field.get("field_name")
        if not name:
            continue
        ft = (field.get("field_type") or "text").lower()
        req = bool(field.get("required"))
        raw = values.get(name)
        if raw is None or raw == "":
            if req:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Missing required metadata field: {name}",
                )
            continue
        if ft == "number":
            try:
                out[name] = float(raw) if "." in str(raw) else int(str(raw))
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid number for {name}",
                ) from exc
        elif ft == "boolean":
            out[name] = str(raw).lower() in ("1", "true", "yes", "on")
        elif ft == "date":
            out[name] = str(raw).strip()
        elif ft == "select":
            opts = field.get("options") or []
            s = str(raw).strip()
            if opts and s not in opts:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid option for {name}")
            out[name] = s
        else:
            out[name] = str(raw).strip()
    return out


class DmsDocumentService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.docs = db["documents"]
        self.types = db["document_types"]
        self.categories = db["document_categories"]
        self.departments = db["departments"]
        self.users = db["users"]
        self.access = DmsAccessService(db)

    async def _enrich(self, doc: dict[str, Any]) -> dict[str, Any]:
        dept = await self.departments.find_one({"_id": doc.get("department_id")})
        cat = await self.categories.find_one({"_id": doc.get("category_id")})
        typ = await self.types.find_one({"_id": doc.get("document_type_id")})
        ub = await self.users.find_one({"_id": doc.get("uploaded_by")})
        uname = ((ub or {}).get("full_name") or "").strip() or None
        return serialize_repository_document(
            doc,
            department_name=(dept or {}).get("name"),
            category_name=(cat or {}).get("name"),
            type_name=(typ or {}).get("name"),
            type_code=(typ or {}).get("code"),
            uploader_name=uname,
        )

    async def _employee_can_view_row(self, user: dict, row: dict[str, Any]) -> bool:
        if user.get("role") == "admin":
            return True
        uc = user.get("company_id")
        if not uc or str(row.get("company_id")) != str(uc):
            return False
        ud = (user.get("department") or "").strip()
        if ud:
            dept = await self.departments.find_one({"_id": row.get("department_id")})
            name = ((dept or {}).get("name") or "").strip().lower()
            if name != ud.lower():
                return False
        return await self.access.can(
            user=user,
            company_id=row["company_id"],
            department_id=row["department_id"],
            permission="view",
        )

    async def _can_read_doc(self, user: dict, row: dict[str, Any]) -> bool:
        return await self._employee_can_view_row(user, row)

    async def list_documents(
        self,
        *,
        user: dict,
        page: int,
        page_size: int,
        search: str | None,
        company_id: str | None,
        department_id: str | None,
        category_id: str | None,
        document_type_id: str | None,
        workflow_status: str | None,
        uploaded_by: str | None,
        start_date: str | None,
        end_date: str | None,
    ) -> tuple[list[dict[str, Any]], int]:
        page = max(page, 1)
        page_size = min(max(page_size, 1), 100)
        skip = (page - 1) * page_size

        match: dict[str, Any] = {"status": "active"}
        if user.get("role") != "admin":
            uc = user.get("company_id")
            if uc:
                cid = _oid(str(uc), label="company_id")
                match["company_id"] = cid
                ud = (user.get("department") or "").strip()
                if ud:
                    dept_ids: list[ObjectId] = []
                    dept_filter = {
                        "company_id": cid,
                        "name": {"$regex": f"^{re.escape(ud)}$", "$options": "i"},
                    }
                    async for d in self.departments.find(dept_filter):
                        dept_ids.append(d["_id"])
                    if not dept_ids:
                        return [], 0
                    match["department_id"] = {"$in": dept_ids}
            else:
                return [], 0
        elif company_id and str(company_id).strip():
            match["company_id"] = _oid(str(company_id), label="company_id")

        if department_id and str(department_id).strip():
            match["department_id"] = _oid(str(department_id), label="department_id")
        if category_id and str(category_id).strip():
            match["category_id"] = _oid(str(category_id), label="category_id")
        if document_type_id and str(document_type_id).strip():
            match["document_type_id"] = _oid(str(document_type_id), label="document_type_id")
        if workflow_status and str(workflow_status).strip():
            match["workflow_status"] = str(workflow_status).strip()
        if uploaded_by and str(uploaded_by).strip():
            match["uploaded_by"] = _oid(str(uploaded_by), label="uploaded_by")

        def _day_start(value: str) -> datetime:
            y, m, d = value.strip().split("-")
            return datetime(int(y), int(m), int(d), tzinfo=timezone.utc)

        def _day_end(value: str) -> datetime:
            dt = _day_start(value)
            return dt.replace(hour=23, minute=59, second=59, microsecond=999999)

        if start_date:
            match.setdefault("uploaded_at", {})["$gte"] = _day_start(start_date)
        if end_date:
            match.setdefault("uploaded_at", {})["$lte"] = _day_end(end_date)

        if search and search.strip():
            rx = re.escape(search.strip())
            match["$or"] = [
                {"title": {"$regex": rx, "$options": "i"}},
                {"description": {"$regex": rx, "$options": "i"}},
                {"original_name": {"$regex": rx, "$options": "i"}},
            ]

        total = await self.docs.count_documents(match)
        cur = self.docs.find(match).sort("_id", -1).skip(skip).limit(page_size)
        rows = [d async for d in cur]
        out: list[dict[str, Any]] = []
        for d in rows:
            out.append(await self._enrich(d))
        return out, total

    async def get_document(self, document_id: str, user: dict) -> dict[str, Any]:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(user, row):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        return await self._enrich(row)

    async def get_raw_document(self, document_id: str, user: dict) -> tuple[dict, Path]:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(user, row):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        path = _resolved_file_path(row["file_path"])
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
        return row, path

    async def upload(
        self,
        *,
        user: dict,
        company_id: str,
        department_id: str,
        category_id: str,
        document_type_id: str,
        title: str,
        description: str,
        metadata_values: str | dict[str, Any],
        file: UploadFile,
    ) -> dict[str, Any]:
        role = user.get("role") or ""
        if role not in ("admin", "employee"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

        cid = _oid(company_id, label="company_id")
        did = _oid(department_id, label="department_id")
        cat = _oid(category_id, label="category_id")
        tid = _oid(document_type_id, label="document_type_id")

        if not await self.access.can(user=user, company_id=cid, department_id=did, permission="upload"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Upload not permitted")

        if role == "employee":
            ud = (user.get("department") or "").strip()
            if ud:
                dept_row = await self.departments.find_one({"_id": did})
                dname = ((dept_row or {}).get("name") or "").strip().lower()
                if dname != ud.lower():
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="You may only upload into your assigned department",
                    )

        typ = await self.types.find_one({"_id": tid, "is_active": True, "company_id": cid})
        if typ is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document type not found")
        if typ.get("department_id") != did or typ.get("category_id") != cat:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Type does not match hierarchy")

        mv = _parse_metadata_values(metadata_values)
        clean_meta = _validate_metadata(typ.get("metadata_schema") or [], mv)

        original = _sanitize_original_name(file.filename or "document")
        mime, ext_token = _mime_and_type(original, file.content_type)
        ext = Path(original).suffix.lower().lstrip(".") or ext_token
        allowed = [str(x).lower().lstrip(".") for x in (typ.get("allowed_extensions") or [])]
        if allowed and ext not in allowed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File extension .{ext} not allowed for this document type",
            )

        data = await file.read()
        size = len(data)
        if size <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")
        if size > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds maximum size of 25MB")

        ext_dot = Path(original).suffix.lower()
        if not ext_dot:
            ext_dot = f".{ext}"
        stored_name = f"{uuid.uuid4().hex}{ext_dot}"
        relative = f"{settings.UPLOAD_DIR}/repository/{stored_name}".replace("\\", "/")
        dest_dir = settings.upload_root / "repository"
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / stored_name
        dest.write_bytes(data)

        uid = _oid(user["id"], label="user id")
        rpid = typ.get("retention_policy_id")
        rp_oid: ObjectId | None = None
        if isinstance(rpid, ObjectId):
            rp_oid = rpid
        elif rpid:
            try:
                rp_oid = ObjectId(str(rpid))
            except InvalidId:
                rp_oid = None

        doc = build_repository_document_doc(
            company_id=cid,
            department_id=did,
            category_id=cat,
            document_type_id=tid,
            title=title or original,
            description=description,
            metadata_values=clean_meta,
            file_name=stored_name,
            original_name=original,
            file_path=relative.replace("\\", "/"),
            file_size=size,
            mime_type=mime,
            uploaded_by=uid,
            retention_policy_id=rp_oid,
        )
        ins = await self.docs.insert_one(doc)
        created = await self.docs.find_one({"_id": ins.inserted_id})

        u = serialize_user(user)
        await create_audit_log(
            self.db,
            event_type="document_upload",
            entity_type="dms_document",
            entity_id=str(ins.inserted_id),
            transaction_id=None,
            user=u,
            metadata={"title": created.get("title"), "document_type_id": str(tid)},
        )

        try:
            from app.services.workflow_service import WorkflowService

            await WorkflowService(self.db).try_auto_start_for_dms_document(ins.inserted_id, u, typ)
        except Exception:
            pass

        return await self._enrich(created)

    async def delete_document(self, document_id: str, user: dict) -> None:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        ok = await self.access.can(
            user=user,
            company_id=row["company_id"],
            department_id=row["department_id"],
            permission="delete",
        )
        if not ok:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Delete not permitted")

        if row.get("legal_hold"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Document is under legal hold")

        path = _resolved_file_path(row["file_path"])
        now = datetime.now(timezone.utc)
        await self.docs.update_one(
            {"_id": oid},
            {"$set": {"status": "deleted", "lifecycle_status": "deleted", "updated_at": now}},
        )
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass

        await create_audit_log(
            self.db,
            event_type="document_delete",
            entity_type="dms_document",
            entity_id=str(oid),
            transaction_id=None,
            user=serialize_user(user),
            metadata={"original_name": row.get("original_name")},
        )
