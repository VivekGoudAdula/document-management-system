"""Enterprise document version control — immutable version history."""

from __future__ import annotations

import logging
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, UploadFile, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.audit_constants import dms_workflow_transaction_id
from app.core.config import settings
from app.models.document_version_model import build_document_version_doc, serialize_document_version
from app.models.user_model import EnterpriseRole, serialize_user
from app.services.audit_service import AuditService
from app.services.dms_document_service import (
    _mime_and_type,
    _resolved_file_path,
    _sanitize_original_name,
    _oid,
)
from app.core.tenancy import user_role

logger = logging.getLogger(__name__)


class DocumentVersionService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.docs = db["documents"]
        self.versions = db["document_versions"]
        self.types = db["document_types"]

    def _performer_snapshot(self, user: dict) -> dict[str, Any]:
        u = serialize_user(user)
        return {
            "user_id": u.get("id") or "",
            "name": u.get("full_name") or u.get("email") or "User",
            "role": u.get("role") or "",
        }

    async def get_latest_version_row(self, document_id: str | ObjectId) -> dict[str, Any] | None:
        doc_oid = document_id if isinstance(document_id, ObjectId) else _oid(str(document_id), label="document_id")
        master = await self.docs.find_one({"_id": doc_oid})
        if master is None:
            return None
        lvid = master.get("latest_version_id")
        if lvid:
            if isinstance(lvid, ObjectId):
                row = await self.versions.find_one({"_id": lvid})
            else:
                try:
                    row = await self.versions.find_one({"_id": ObjectId(str(lvid))})
                except InvalidId:
                    row = None
            if row:
                return row
        cv = int(master.get("current_version") or master.get("version") or 1)
        return await self.versions.find_one({"document_id": str(doc_oid), "version_number": cv})

    async def get_version_row(self, document_id: str, version_id: str) -> dict[str, Any]:
        doc_oid = _oid(document_id, label="document_id")
        ver_oid = _oid(version_id, label="version_id")
        row = await self.versions.find_one({"_id": ver_oid, "document_id": str(doc_oid)})
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
        return row

    async def sync_master_from_version(self, master: dict[str, Any], version_row: dict[str, Any]) -> None:
        """Denormalize latest version file fields onto master for list/API backward compatibility."""
        now = datetime.now(timezone.utc)
        ub = version_row.get("uploaded_by") or {}
        uid = ub.get("user_id")
        uploaded_by_oid: ObjectId | None = None
        if uid:
            try:
                uploaded_by_oid = ObjectId(str(uid))
            except InvalidId:
                uploaded_by_oid = None
        patch: dict[str, Any] = {
            "current_version": int(version_row.get("version_number") or 1),
            "latest_version_id": version_row["_id"],
            "version": int(version_row.get("version_number") or 1),
            "file_name": version_row.get("file_name"),
            "original_name": version_row.get("original_file_name"),
            "file_path": version_row.get("file_path"),
            "file_size": version_row.get("file_size"),
            "mime_type": version_row.get("mime_type"),
            "metadata_values": version_row.get("metadata_values") or {},
            "updated_at": now,
        }
        if uploaded_by_oid is not None:
            patch["uploaded_by"] = uploaded_by_oid
        await self.docs.update_one({"_id": master["_id"]}, {"$set": patch})

    async def _store_file(
        self,
        *,
        file: UploadFile,
        document_id: ObjectId,
        version_number: int,
    ) -> tuple[str, str, str, int, str]:
        original = _sanitize_original_name(file.filename or "document")
        mime, ext_token = _mime_and_type(original, file.content_type)
        ext_dot = Path(original).suffix.lower()
        if not ext_dot:
            ext_dot = f".{ext_token}"
        stored_name = f"{document_id}_{version_number}_{uuid.uuid4().hex}{ext_dot}"
        relative = f"{settings.UPLOAD_DIR}/repository/versions/{stored_name}".replace("\\", "/")
        dest_dir = settings.upload_root / "repository" / "versions"
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / stored_name
        data = await file.read()
        size = len(data)
        if size <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")
        if size > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds maximum size of 25MB")
        dest.write_bytes(data)
        return stored_name, original, relative.replace("\\", "/"), size, mime

    async def create_initial_version(
        self,
        *,
        master: dict[str, Any],
        file: UploadFile,
        user: dict,
        metadata_values: dict[str, Any],
        change_summary: str = "Initial upload",
    ) -> dict[str, Any]:
        doc_oid = master["_id"]
        stored_name, original, relative, size, mime = await self._store_file(
            file=file, document_id=doc_oid, version_number=1
        )
        ver_doc = build_document_version_doc(
            document_id=doc_oid,
            version_number=1,
            file_name=stored_name,
            original_file_name=original,
            file_path=relative,
            file_size=size,
            mime_type=mime,
            uploaded_by=self._performer_snapshot(user),
            metadata_values=metadata_values,
            change_summary=change_summary,
            workflow_status=master.get("workflow_status") or "none",
        )
        ins = await self.versions.insert_one(ver_doc)
        ver_row = await self.versions.find_one({"_id": ins.inserted_id})
        await self.docs.update_one(
            {"_id": doc_oid},
            {
                "$set": {
                    "current_version": 1,
                    "latest_version_id": ins.inserted_id,
                    "version": 1,
                    "created_by": master.get("uploaded_by") or master.get("created_by"),
                }
            },
        )
        if ver_row:
            await self.sync_master_from_version(master, ver_row)
        return ver_row or {}

    async def migrate_document_to_versions(self, master: dict[str, Any]) -> bool:
        """Idempotent: create v1 from legacy file fields on master document."""
        doc_id = str(master["_id"])
        existing = await self.versions.find_one({"document_id": doc_id, "version_number": 1})
        if existing:
            if not master.get("latest_version_id"):
                await self.sync_master_from_version(master, existing)
            return False

        fp = (master.get("file_path") or "").strip()
        if not fp:
            return False

        ub_oid = master.get("uploaded_by") or master.get("created_by")
        ub_snap = {"user_id": str(ub_oid) if ub_oid else "", "name": "System", "role": ""}
        if ub_oid:
            u = await self.db["users"].find_one({"_id": ub_oid})
            if u:
                ub_snap = {
                    "user_id": str(ub_oid),
                    "name": (u.get("full_name") or u.get("email") or "User"),
                    "role": (u.get("role") or ""),
                }

        ver_doc = build_document_version_doc(
            document_id=master["_id"],
            version_number=1,
            file_name=master.get("file_name") or "file",
            original_file_name=master.get("original_name") or master.get("title") or "document",
            file_path=fp,
            file_size=int(master.get("file_size") or 0),
            mime_type=master.get("mime_type") or "application/octet-stream",
            uploaded_by=ub_snap,
            metadata_values=master.get("metadata_values") or {},
            change_summary="Migrated initial version",
            workflow_status=master.get("workflow_status") or "none",
        )
        ins = await self.versions.insert_one(ver_doc)
        ver_row = await self.versions.find_one({"_id": ins.inserted_id})
        if ver_row:
            await self.docs.update_one(
                {"_id": master["_id"]},
                {
                    "$set": {
                        "current_version": int(master.get("version") or 1),
                        "latest_version_id": ins.inserted_id,
                        "created_by": ub_oid,
                    }
                },
            )
            await self.sync_master_from_version(master, ver_row)
        return True

    async def migrate_all_legacy_documents(self) -> int:
        count = 0
        async for doc in self.docs.find({"status": {"$ne": "deleted"}}):
            if await self.migrate_document_to_versions(doc):
                count += 1
        return count

    async def list_versions(self, document_id: str, user: dict) -> list[dict[str, Any]]:
        doc_oid = _oid(document_id, label="document_id")
        master = await self.docs.find_one({"_id": doc_oid, "status": "active"})
        if master is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        from app.services.dms_document_service import DmsDocumentService

        if not await DmsDocumentService(self.db)._can_read_doc(user, master):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        await self.migrate_document_to_versions(master)
        current = int(master.get("current_version") or master.get("version") or 1)
        cur = self.versions.find({"document_id": str(doc_oid)}).sort("version_number", -1)
        out: list[dict[str, Any]] = []
        async for row in cur:
            vn = int(row.get("version_number") or 0)
            out.append(serialize_document_version(row, is_current=(vn == current)))
        return out

    def _can_upload_version(self, user: dict, master: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return True
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            return True
        uid = user.get("id") or user.get("_id") or ""
        return bool(uid) and str(master.get("uploaded_by") or master.get("created_by")) == str(uid)

    def _can_restore_version(self, user: dict, master: dict[str, Any]) -> bool:
        role = user_role(user)
        if role in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
            return True
        if role == EnterpriseRole.DEPARTMENT_POC.value:
            from app.services.access_control_service import AccessControlService

            return AccessControlService.can_access_department(user, master.get("department_id"))
        return False

    async def upload_new_version(
        self,
        document_id: str,
        *,
        user: dict,
        file: UploadFile,
        change_summary: str,
    ) -> dict[str, Any]:
        doc_oid = _oid(document_id, label="document_id")
        master = await self.docs.find_one({"_id": doc_oid, "status": "active"})
        if master is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        from app.services.dms_document_service import DmsDocumentService

        if not await DmsDocumentService(self.db)._can_read_doc(user, master):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not self._can_upload_version(user, master):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Version upload not permitted")

        await self.migrate_document_to_versions(master)
        master = await self.docs.find_one({"_id": doc_oid}) or master

        typ = await self.types.find_one({"_id": master.get("document_type_id")})
        allowed_exts = [str(x).lower().lstrip(".") for x in ((typ or {}).get("allowed_extensions") or [])]
        original = _sanitize_original_name(file.filename or "document")
        ext = Path(original).suffix.lower().lstrip(".")
        if allowed_exts and ext and ext not in allowed_exts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File extension .{ext} not allowed for this document type",
            )

        current = int(master.get("current_version") or master.get("version") or 1)
        new_num = current + 1
        stored_name, orig, relative, size, mime = await self._store_file(
            file=file, document_id=doc_oid, version_number=new_num
        )

        wf_status = "none"
        if typ and typ.get("workflow_required"):
            wf_status = "pending_approval"

        ver_doc = build_document_version_doc(
            document_id=doc_oid,
            version_number=new_num,
            file_name=stored_name,
            original_file_name=orig,
            file_path=relative,
            file_size=size,
            mime_type=mime,
            uploaded_by=self._performer_snapshot(user),
            metadata_values=master.get("metadata_values") or {},
            change_summary=change_summary or f"Version {new_num} uploaded",
            workflow_status=wf_status,
        )
        ins = await self.versions.insert_one(ver_doc)
        ver_row = await self.versions.find_one({"_id": ins.inserted_id}) or {}

        await self.docs.update_one(
            {"_id": doc_oid},
            {
                "$set": {
                    "current_version": new_num,
                    "latest_version_id": ins.inserted_id,
                    "workflow_status": wf_status,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
        master = await self.docs.find_one({"_id": doc_oid}) or master
        await self.sync_master_from_version(master, ver_row)

        actor = serialize_user(user)
        doc_id = str(doc_oid)
        await AuditService.log_event(
            self.db,
            event_type="document_version_uploaded",
            performed_by=actor,
            company_id=master.get("company_id"),
            department_id=master.get("department_id"),
            document_id=doc_id,
            document_type_id=str(master.get("document_type_id") or ""),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={"entity_type": "document", "entity_id": doc_id, "entity_name": master.get("title")},
            metadata={
                "version_number": new_num,
                "change_summary": change_summary,
                "file_name": orig,
                "file_size": size,
            },
            message=f"Uploaded version {new_num}",
        )

        if typ and typ.get("workflow_required"):
            from app.services.workflow_service import WorkflowService

            await WorkflowService(self.db).restart_workflow_for_dms_document(doc_oid, actor, typ)

        return serialize_document_version(ver_row, is_current=True)

    async def restore_version(
        self,
        document_id: str,
        version_id: str,
        *,
        user: dict,
        change_summary: str | None = None,
    ) -> dict[str, Any]:
        doc_oid = _oid(document_id, label="document_id")
        master = await self.docs.find_one({"_id": doc_oid, "status": "active"})
        if master is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        if not self._can_restore_version(user, master):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Restore not permitted")

        source = await self.get_version_row(document_id, version_id)
        src_num = int(source.get("version_number") or 1)
        current = int(master.get("current_version") or master.get("version") or 1)
        new_num = current + 1

        src_path = _resolved_file_path(source["file_path"])
        if not src_path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source version file missing")

        ext_dot = Path(source.get("original_file_name") or "file").suffix.lower() or ".bin"
        stored_name = f"{doc_oid}_{new_num}_{uuid.uuid4().hex}{ext_dot}"
        relative = f"{settings.UPLOAD_DIR}/repository/versions/{stored_name}".replace("\\", "/")
        dest = settings.upload_root / "repository" / "versions" / stored_name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_path, dest)

        typ = await self.types.find_one({"_id": master.get("document_type_id")})
        wf_status = "none"
        if typ and typ.get("workflow_required"):
            wf_status = "pending_approval"

        summary = (change_summary or "").strip() or f"Restored from version {src_num}"
        ver_doc = build_document_version_doc(
            document_id=doc_oid,
            version_number=new_num,
            file_name=stored_name,
            original_file_name=source.get("original_file_name") or "document",
            file_path=relative,
            file_size=int(source.get("file_size") or 0),
            mime_type=source.get("mime_type") or "application/octet-stream",
            uploaded_by=self._performer_snapshot(user),
            metadata_values=source.get("metadata_values") or master.get("metadata_values") or {},
            change_summary=summary,
            workflow_status=wf_status,
            is_restored_version=True,
            restored_from_version=src_num,
        )
        ins = await self.versions.insert_one(ver_doc)
        ver_row = await self.versions.find_one({"_id": ins.inserted_id}) or {}

        await self.docs.update_one(
            {"_id": doc_oid},
            {
                "$set": {
                    "current_version": new_num,
                    "latest_version_id": ins.inserted_id,
                    "workflow_status": wf_status,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
        master = await self.docs.find_one({"_id": doc_oid}) or master
        await self.sync_master_from_version(master, ver_row)

        actor = serialize_user(user)
        doc_id = str(doc_oid)
        await AuditService.log_event(
            self.db,
            event_type="document_version_restored",
            performed_by=actor,
            company_id=master.get("company_id"),
            department_id=master.get("department_id"),
            document_id=doc_id,
            document_type_id=str(master.get("document_type_id") or ""),
            entity_type="document",
            entity_id=doc_id,
            transaction_id=dms_workflow_transaction_id(doc_id),
            target_entity={"entity_type": "document", "entity_id": doc_id, "entity_name": master.get("title")},
            metadata={
                "restored_from_version": src_num,
                "new_version": new_num,
                "change_summary": summary,
            },
            message=f"Restored version {src_num} as version {new_num}",
        )

        if typ and typ.get("workflow_required"):
            from app.services.workflow_service import WorkflowService

            await WorkflowService(self.db).restart_workflow_for_dms_document(doc_oid, actor, typ)

        return serialize_document_version(ver_row, is_current=True)

    async def get_version_file(self, document_id: str, version_id: str, user: dict) -> tuple[dict, dict, Path]:
        doc_oid = _oid(document_id, label="document_id")
        master = await self.docs.find_one({"_id": doc_oid})
        if master is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        from app.services.dms_document_service import DmsDocumentService

        if not await DmsDocumentService(self.db)._can_read_doc(user, master):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        ver = await self.get_version_row(document_id, version_id)
        path = _resolved_file_path(ver["file_path"])
        if not path.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
        return master, ver, path
