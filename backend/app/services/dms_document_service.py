"""Enterprise document repository: list, upload, preview, detail, delete."""

from __future__ import annotations

import json
import logging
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
from app.core.audit_constants import dms_workflow_transaction_id
from app.services.audit_service import AuditService
from app.core.tenancy import apply_department_scope, user_company_oid, user_department_oid, user_role
from app.services.access_control_service import AccessControlService, can_manage_all_documents, allowed_department_oids
from app.models.user_model import EnterpriseRole, serialize_user
from app.services.dms_access_service import DmsAccessService

logger = logging.getLogger(__name__)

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
        self.shares = db["document_shares"]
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

    async def _shared_view_granted(self, user: dict, row: dict[str, Any]) -> bool:
        return await AccessControlService.has_document_share_grant(self.db, user=user, row=row, permission_required="view")

    async def _shared_view_document_ids(self, user: dict) -> set[str]:
        return await AccessControlService.shared_view_document_ids(self.db, user=user)

    async def _employee_can_view_row(self, user: dict, row: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            if role == EnterpriseRole.COMPANY_ADMIN.value:
                uc = user.get("company_id")
                if not uc or str(row.get("company_id")) != str(uc):
                    return False
            return True
        if await self._shared_view_granted(user, row):
            return True
        if not AccessControlService.can_access_document_row(user, row):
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

        match: dict[str, Any] = apply_department_scope(user, {"status": "active"})
        role = user_role(user)
        if role == EnterpriseRole.SUPER_ADMIN.value and company_id and str(company_id).strip():
            match["company_id"] = _oid(str(company_id), label="company_id")

        if department_id and str(department_id).strip():
            match = AccessControlService.apply_department_query_param(user, match, department_id)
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

        # Shared-document visibility: department isolation must be bypassed when `document_shares` grants access.
        if user_role(user) not in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            shared_ids = await self._shared_view_document_ids(user)
            if shared_ids:
                shared_oids: list[ObjectId] = []
                for sid in shared_ids:
                    try:
                        shared_oids.append(ObjectId(sid))
                    except Exception:
                        continue
                if shared_oids:
                    shared_match = dict(match)
                    if not (department_id and str(department_id).strip()):
                        shared_match.pop("department_id", None)
                    shared_match["_id"] = {"$in": shared_oids}
                    match = {"$or": [match, shared_match]}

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
            await self._log_access_denied(user, row, document_id, action="view")
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        return await self._enrich(row)

    async def _log_access_denied(self, user: dict, row: dict[str, Any], document_id: str, *, action: str) -> None:
        await AuditService.log_event(
            self.db,
            event_type="security_access_denied",
            performed_by=serialize_user(user) if user else None,
            company_id=row.get("company_id"),
            department_id=row.get("department_id"),
            document_id=document_id,
            entity_type="document",
            entity_id=document_id,
            metadata={"action": action, "reason": "insufficient_permissions"},
            status="failed",
            message=f"Access denied — {action}",
        )

    async def get_raw_document(self, document_id: str, user: dict) -> tuple[dict, Path]:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(user, row):
            await self._log_access_denied(user, row, document_id, action="download_or_preview")
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        from app.services.document_version_service import DocumentVersionService

        vs = DocumentVersionService(self.db)
        await vs.migrate_document_to_versions(row)
        row = await self.docs.find_one({"_id": oid}) or row
        ver = await vs.get_latest_version_row(oid)
        if ver is None or not ver.get("file_path"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document file not found")
        path = _resolved_file_path(ver["file_path"])
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
        return row, path

    async def upload(
        self,
        *,
        user: dict,
        company_id: str | None,
        department_id: str,
        category_id: str,
        document_type_id: str,
        title: str,
        description: str,
        metadata_values: str | dict[str, Any],
        file: UploadFile,
    ) -> dict[str, Any]:
        role = user_role(user)
        if role not in (
            EnterpriseRole.SUPER_ADMIN.value,
            EnterpriseRole.COMPANY_ADMIN.value,
            EnterpriseRole.DEPARTMENT_POC.value,
            EnterpriseRole.EMPLOYEE.value,
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")

        cid = user_company_oid(user)
        if role == EnterpriseRole.SUPER_ADMIN.value and company_id and str(company_id).strip():
            cid = _oid(company_id, label="company_id")
        if cid is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Company is required")
        did = _oid(department_id, label="department_id")
        cat = _oid(category_id, label="category_id")
        tid = _oid(document_type_id, label="document_type_id")

        if not await self.access.can(user=user, company_id=cid, department_id=did, permission="upload"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Upload not permitted")

        if not AccessControlService.can_access_department(user, did):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Upload not permitted for this department")
        if role in (EnterpriseRole.EMPLOYEE.value, EnterpriseRole.DEPARTMENT_POC.value) and not can_manage_all_documents(
            user
        ):
            assigned = user_department_oid(user)
            if assigned is None or assigned != did:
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
            file_name="pending",
            original_name=original,
            file_path="",
            file_size=0,
            mime_type=mime,
            uploaded_by=uid,
            retention_policy_id=rp_oid,
        )
        doc["current_version"] = 0
        doc["created_by"] = uid
        ins = await self.docs.insert_one(doc)
        created = await self.docs.find_one({"_id": ins.inserted_id})

        from app.services.document_version_service import DocumentVersionService

        vs = DocumentVersionService(self.db)
        await vs.create_initial_version(
            master=created or doc,
            file=file,
            user=user,
            metadata_values=clean_meta,
            change_summary="Initial upload",
        )
        created = await self.docs.find_one({"_id": ins.inserted_id})

        u = serialize_user(user)
        doc_id = str(ins.inserted_id)
        ext_label = Path(original).suffix.lstrip(".").lower() or ext
        size = int((created or {}).get("file_size") or 0)
        await AuditService.log_event(
            self.db,
            event_type="document_uploaded",
            performed_by=u,
            company_id=cid,
            department_id=did,
            document_id=doc_id,
            document_type_id=str(tid),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={
                "entity_type": "document",
                "entity_id": doc_id,
                "entity_name": (created or {}).get("title") or original,
            },
            metadata={
                "file_name": original,
                "extension": ext_label,
                "file_size": size,
                "version_number": 1,
                "document_type_id": str(tid),
            },
            message="Document uploaded successfully",
        )
        await AuditService.log_event(
            self.db,
            event_type="document_version_uploaded",
            performed_by=u,
            company_id=cid,
            department_id=did,
            document_id=doc_id,
            document_type_id=str(tid),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={
                "entity_type": "document",
                "entity_id": doc_id,
                "entity_name": (created or {}).get("title") or original,
            },
            metadata={"version_number": 1, "change_summary": "Initial upload"},
            message="Uploaded version 1",
        )

        from app.services.workflow_service import WorkflowService

        fresh_typ = await self.types.find_one({"_id": tid}) or typ
        try:
            await WorkflowService(self.db).try_auto_start_for_dms_document(ins.inserted_id, u, fresh_typ)
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("Workflow auto-start failed for document %s", ins.inserted_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Document was saved but the approval workflow could not start. Check workflow approvers and try again.",
            ) from exc

        created = await self.docs.find_one({"_id": ins.inserted_id})
        return await self._enrich(created or {})

    async def start_workflow_for_document(self, document_id: str, user: dict) -> dict[str, Any]:
        """Start approval workflow on an existing document (e.g. after a failed silent start)."""
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(user, row):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        ws = (row.get("workflow_status") or "none").lower()
        if ws not in ("none", ""):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Workflow already active (status: {ws})",
            )
        typ = await self.types.find_one({"_id": row.get("document_type_id")})
        if typ is None or not typ.get("workflow_required"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This document type does not require workflow approval",
            )
        from app.services.workflow_service import WorkflowService

        u = serialize_user(user)
        await WorkflowService(self.db).try_auto_start_for_dms_document(oid, u, typ)
        fresh = await self.docs.find_one({"_id": oid})
        return await self._enrich(fresh or {})

    def _can_edit_document(self, *, user: dict, row: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return True
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            return bool(row.get("department_id")) and row.get("department_id") == user.get("department_id")
        uid = user.get("id") or user.get("_id") or ""
        return bool(uid) and str(row.get("uploaded_by")) == str(uid)

    async def _can_edit_document_async(self, *, user: dict, row: dict[str, Any]) -> bool:
        if self._can_edit_document(user=user, row=row):
            return True
        return await AccessControlService.has_document_share_grant(
            self.db, user=user, row=row, permission_required="edit"
        )

    def _can_delete_or_share_document(self, *, user: dict, row: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return True
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            return AccessControlService.can_access_department(user, row.get("department_id"))
        return False

    async def edit_document(
        self,
        document_id: str,
        *,
        actor: dict,
        payload: dict[str, Any],
        file: UploadFile | None = None,
    ) -> dict[str, Any]:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(actor, row):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_edit_document_async(user=actor, row=row):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Edit not permitted")

        if file is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="To replace the file, use Upload New Version from the document workspace",
            )

        now = datetime.now(timezone.utc)
        title = payload.get("title", row.get("title") or row.get("original_name") or "")
        description = payload.get("description", row.get("description") or "")
        tags_payload = payload.get("tags", row.get("tags") or [])
        tags: list[str]
        if isinstance(tags_payload, list):
            tags = [str(t).strip() for t in tags_payload if str(t).strip()]
        elif isinstance(tags_payload, str):
            tags = [t.strip() for t in tags_payload.split(",") if t.strip()]
        else:
            tags = list(row.get("tags") or [])

        new_category_id = payload.get("category_id") or str(row.get("category_id"))
        new_document_type_id = payload.get("document_type_id") or str(row.get("document_type_id"))
        cat_oid = _oid(str(new_category_id), label="category_id")
        typ_oid = _oid(str(new_document_type_id), label="document_type_id")

        cat = await self.categories.find_one({"_id": cat_oid, "company_id": row.get("company_id")})
        if cat is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category")
        new_department_id = cat.get("department_id")

        typ = await self.types.find_one(
            {
                "_id": typ_oid,
                "company_id": row.get("company_id"),
                "department_id": new_department_id,
                "category_id": cat_oid,
                "is_active": True,
            },
        )
        if typ is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid document type for category/department")

        # Validate metadata against the selected document type schema.
        metadata_values = payload.get("metadata_values", row.get("metadata_values") or {})
        mv = metadata_values if isinstance(metadata_values, dict) else {}
        clean_meta = _validate_metadata(typ.get("metadata_schema") or [], mv)

        allowed_exts = [str(x).lower().lstrip(".") for x in (typ.get("allowed_extensions") or [])]
        ext = Path(row.get("original_name") or "").suffix.lower().lstrip(".")
        if allowed_exts and ext and ext.lower() not in allowed_exts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New document type not compatible with existing file extension",
            )

        changed_fields: list[dict[str, Any]] = []
        if (row.get("title") or "") != title:
            changed_fields.append({"field": "title", "old": row.get("title") or "", "new": title})
        if (row.get("description") or "") != description:
            changed_fields.append({"field": "description", "old": row.get("description") or "", "new": description})
        if list(row.get("tags") or []) != tags:
            changed_fields.append({"field": "tags", "old": list(row.get("tags") or []), "new": tags})

        old_meta = row.get("metadata_values") or {}
        keys = set(old_meta.keys()) | set(clean_meta.keys())
        for k in sorted(keys):
            if old_meta.get(k) != clean_meta.get(k):
                changed_fields.append({"field": k, "old": old_meta.get(k), "new": clean_meta.get(k)})

        if str(row.get("category_id")) != str(cat_oid):
            changed_fields.append({"field": "category_id", "old": str(row.get("category_id")), "new": str(cat_oid)})
        if str(row.get("document_type_id")) != str(typ_oid):
            changed_fields.append({"field": "document_type_id", "old": str(row.get("document_type_id")), "new": str(typ_oid)})

        set_fields: dict[str, Any] = {
            "title": title,
            "description": description,
            "tags": tags,
            "metadata_values": clean_meta,
            "category_id": cat_oid,
            "department_id": new_department_id,
            "document_type_id": typ_oid,
            "updated_at": now,
        }

        await self.docs.update_one({"_id": oid}, {"$set": set_fields})

        from app.services.document_version_service import DocumentVersionService

        vs = DocumentVersionService(self.db)
        latest = await vs.get_latest_version_row(oid)
        if latest:
            await self.versions_update_metadata(latest["_id"], clean_meta)

        updated = await self.docs.find_one({"_id": oid})

        actor_snap = serialize_user(actor)
        doc_id = str(oid)
        target = {"entity_type": "document", "entity_id": doc_id, "entity_name": title}
        txn = dms_workflow_transaction_id(doc_id)

        if changed_fields:
            await AuditService.log_event(
                self.db,
                event_type="document_metadata_updated",
                performed_by=actor_snap,
                company_id=row.get("company_id"),
                department_id=new_department_id,
                document_id=doc_id,
                document_type_id=str(typ_oid),
                entity_type="document",
                entity_id=doc_id,
                transaction_id=txn,
                target_entity=target,
                metadata={"changed_fields": changed_fields, "old_values": old_meta, "new_values": clean_meta},
                message="Document metadata updated",
            )

        return await self._enrich(updated or {})

    async def versions_update_metadata(self, version_oid: ObjectId, metadata: dict[str, Any]) -> None:
        await self.db["document_versions"].update_one(
            {"_id": version_oid},
            {"$set": {"metadata_values": metadata}},
        )

    async def share_document(self, document_id: str, *, actor: dict, payload: dict[str, Any]) -> None:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not await self._can_read_doc(actor, row):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not self._can_delete_or_share_document(user=actor, row=row):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Share not permitted")

        share_type = payload.get("share_type") or "user"
        permission = (payload.get("permission") or "view").lower()
        expires_at_raw = payload.get("expires_at")

        expires_at = None
        if expires_at_raw:
            # Accept YYYY-MM-DD from UI.
            try:
                if isinstance(expires_at_raw, str):
                    d = expires_at_raw.strip()
                    y, m, dd = d.split("-")
                    expires_at = datetime(int(y), int(m), int(dd), 23, 59, 59, 999999, tzinfo=timezone.utc)
                else:
                    expires_at = expires_at_raw
            except Exception:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid expires_at")

        shared_by = actor.get("id") or actor.get("_id") or ""
        if not shared_by:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid actor")

        shared_user_id = None
        shared_department_id = None
        if share_type == "user":
            suid = payload.get("shared_user_id")
            if not suid:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="shared_user_id is required")
            suid_oid = _oid(str(suid), label="shared_user_id")
            su_row = await self.users.find_one({"_id": suid_oid, "company_id": row.get("company_id")})
            if su_row is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not in company")
            shared_user_id = str(suid_oid)
        elif share_type == "department":
            sdid = payload.get("shared_department_id")
            if not sdid:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="shared_department_id is required")
            sd_oid = _oid(str(sdid), label="shared_department_id")
            sd_row = await self.departments.find_one({"_id": sd_oid, "company_id": row.get("company_id")})
            if sd_row is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department not in company")
            shared_department_id = str(sd_oid)
        else:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid share_type")

        doc_id = str(oid)
        share_target_label = ""
        if shared_user_id:
            su = await self.users.find_one({"_id": _oid(shared_user_id, label="shared_user_id")})
            share_target_label = (su or {}).get("full_name") or (su or {}).get("email") or "User"
        elif shared_department_id:
            sd = await self.departments.find_one({"_id": _oid(shared_department_id, label="shared_department_id")})
            share_target_label = (sd or {}).get("name") or "Department"

        await self.shares.insert_one(
            {
                "document_id": doc_id,
                "shared_by": str(shared_by),
                "shared_with_user_id": shared_user_id,
                "shared_with_department_id": shared_department_id,
                "permission": permission,
                "expires_at": expires_at,
                "created_at": datetime.now(timezone.utc),
            },
        )

        actor_snap = serialize_user(actor)
        doc_title = row.get("title") or row.get("original_name") or "Document"
        actor_name = (actor_snap or {}).get("name") or "User"
        share_msg = f"{actor_name} shared {doc_title}"
        if share_target_label:
            share_msg += f" with {share_target_label}"
        await AuditService.log_event(
            self.db,
            event_type="document_shared",
            performed_by=actor_snap,
            company_id=row.get("company_id"),
            department_id=row.get("department_id"),
            document_id=doc_id,
            document_type_id=str(row.get("document_type_id") or ""),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={"entity_type": "document", "entity_id": doc_id, "entity_name": doc_title},
            metadata={
                "shared_with_user_id": shared_user_id,
                "shared_with_department_id": shared_department_id,
                "shared_with_label": share_target_label,
                "permission": permission,
                "expires_at": expires_at.isoformat() if expires_at else None,
            },
            message=share_msg,
        )

        return

    async def delete_document(self, document_id: str, user: dict) -> None:
        oid = _oid(document_id, label="document_id")
        row = await self.docs.find_one({"_id": oid, "status": "active"})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        role = user_role(user)
        if role not in (
            EnterpriseRole.SUPER_ADMIN.value,
            EnterpriseRole.COMPANY_ADMIN.value,
            EnterpriseRole.DEPARTMENT_POC.value,
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Delete not permitted")
        if role == EnterpriseRole.COMPANY_ADMIN.value:
            if user.get("company_id") is None or str(user.get("company_id")) != str(row.get("company_id")):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Delete not permitted")
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            if not AccessControlService.can_access_department(user, row.get("department_id")):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Delete not permitted")

        if row.get("legal_hold"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Document is under legal hold")

        now = datetime.now(timezone.utc)
        await self.docs.update_one(
            {"_id": oid},
            {
                "$set": {
                    "status": "deleted",
                    "lifecycle_status": "deleted",
                    "updated_at": now,
                    "is_deleted": True,
                    "deleted_at": now,
                    "deleted_by": user.get("id") or user.get("_id"),
                }
            },
        )

        u = serialize_user(user)
        doc_id = str(oid)
        await AuditService.log_event(
            self.db,
            event_type="document_deleted",
            performed_by=u,
            company_id=row.get("company_id"),
            department_id=row.get("department_id"),
            document_id=doc_id,
            document_type_id=str(row.get("document_type_id") or ""),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={
                "entity_type": "document",
                "entity_id": doc_id,
                "entity_name": row.get("title") or row.get("original_name"),
            },
            metadata={
                "original_name": row.get("original_name"),
                "deleted_at": now.isoformat(),
                "deleted_by": user.get("id") or user.get("_id"),
            },
            message="Document deleted",
        )
