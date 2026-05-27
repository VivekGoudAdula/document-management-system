from __future__ import annotations

import re
import shutil
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.config import settings
from app.models.retention_model import (
    build_archived_document_doc,
    build_retention_policy_doc,
    serialize_archived_document,
    serialize_retention_policy,
)
from app.schemas.retention_schema import RetentionPolicyCreateRequest, RetentionPolicyUpdateRequest
from app.services.audit_logger import create_audit_log
from app.services.audit_service import AuditService


def _oid(value: str, *, label: str = "id") -> ObjectId:
    try:
        return ObjectId(value)
    except InvalidId as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {label}") from exc


def _visible_doc_filter() -> dict[str, Any]:
    return {
        "status": "active",
        "$or": [
            {"lifecycle_status": {"$exists": False}},
            {"lifecycle_status": {"$in": [None, "", "active", "under_legal_hold"]}},
        ],
    }


class RetentionService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.policies = db["retention_policies"]
        self.archived = db["archived_documents"]
        self.docs = db["procurement_documents"]
        self.tx = db["procurement_transactions"]

    async def create_policy(self, payload: RetentionPolicyCreateRequest, *, actor: dict) -> dict[str, Any]:
        doc = build_retention_policy_doc(
            policy_name=payload.policy_name,
            document_types=payload.document_types,
            retention_days=payload.retention_days,
            auto_archive=payload.auto_archive,
            auto_delete=payload.auto_delete,
            legal_hold_enabled=payload.legal_hold_enabled,
            is_active=True,
            created_by=str(actor.get("id") or ""),
        )
        ins = await self.policies.insert_one(doc)
        fresh = await self.policies.find_one({"_id": ins.inserted_id})
        await create_audit_log(
            self.db,
            event_type="retention_policy_created",
            entity_type="retention_policy",
            entity_id=str(ins.inserted_id),
            transaction_id=None,
            user=actor,
            metadata={"policy_name": payload.policy_name},
        )
        return serialize_retention_policy(fresh or doc)

    async def list_policies(self) -> list[dict[str, Any]]:
        cur = self.policies.find({})
        rows = [r async for r in cur]
        rows.sort(key=lambda d: d.get("created_at") or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
        return [serialize_retention_policy(r) for r in rows]

    async def update_policy(self, policy_id: str, payload: RetentionPolicyUpdateRequest, *, actor: dict) -> dict[str, Any]:
        pid = _oid(policy_id, label="policy_id")
        patch: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
        if payload.policy_name is not None:
            patch["policy_name"] = payload.policy_name.strip()
        if payload.document_types is not None:
            patch["document_types"] = [x.strip().upper() for x in payload.document_types if x and str(x).strip()]
        if payload.retention_days is not None:
            patch["retention_days"] = payload.retention_days
        if payload.auto_archive is not None:
            patch["auto_archive"] = payload.auto_archive
        if payload.auto_delete is not None:
            patch["auto_delete"] = payload.auto_delete
        if payload.legal_hold_enabled is not None:
            patch["legal_hold_enabled"] = payload.legal_hold_enabled
        if payload.is_active is not None:
            patch["is_active"] = payload.is_active
        res = await self.policies.update_one({"_id": pid}, {"$set": patch})
        if res.matched_count == 0:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found")
        fresh = await self.policies.find_one({"_id": pid})
        await create_audit_log(
            self.db,
            event_type="retention_policy_updated",
            entity_type="retention_policy",
            entity_id=policy_id,
            transaction_id=None,
            user=actor,
            metadata={"fields": list(patch.keys())},
        )
        return serialize_retention_policy(fresh or {})

    async def list_archived(
        self,
        *,
        page: int,
        page_size: int,
        search: str | None,
        restore_available: bool | None,
        user: dict,
    ) -> tuple[list[dict[str, Any]], int]:
        q: dict[str, Any] = {}
        if restore_available is not None:
            q["restore_available"] = restore_available
        if search and search.strip():
            rx = re.escape(search.strip())
            q["$or"] = [
                {"original_name": {"$regex": rx, "$options": "i"}},
                {"file_name": {"$regex": rx, "$options": "i"}},
                {"public_transaction_id": {"$regex": rx, "$options": "i"}},
                {"transaction_id": {"$regex": rx, "$options": "i"}},
            ]
        if user.get("role") != "admin":
            tids = await self._employee_txn_ids(user)
            q["transaction_id"] = {"$in": list(tids)} if tids else {"$in": []}

        skip = (page - 1) * page_size
        total = await self.archived.count_documents(q)
        cur = self.archived.find(q).sort("archived_at", -1).skip(skip).limit(page_size)
        items = [serialize_archived_document(d) async for d in cur]
        return items, total

    async def _employee_txn_ids(self, user: dict) -> set[str]:
        uid = _oid(user["id"], label="user id")
        match = {
            "$or": [
                {"assigned_employee_ids": {"$exists": False}},
                {"assigned_employee_ids": {"$size": 0}},
                {"assigned_employee_ids": uid},
            ]
        }
        return {str(r["_id"]) async for r in self.tx.find(match, {"_id": 1})}

    async def apply_policy(self, policy_id: str, *, actor: dict) -> dict[str, Any]:
        return await self._run_retention_for_policy(policy_id, actor=actor)

    async def process_retention_policies(self, *, actor: dict | None = None) -> dict[str, Any]:
        """Evaluate all active policies with auto_archive."""
        total_archived = 0
        total_skipped_hold = 0
        errors: list[str] = []
        async for pol in self.policies.find({"is_active": True, "auto_archive": True}):
            try:
                r = await self._archive_eligible_for_policy(pol, actor=actor, reason="Scheduled retention processing")
                total_archived += int(r.get("archived_count", 0))
                total_skipped_hold += int(r.get("skipped_legal_hold", 0))
            except Exception as exc:
                errors.append(f"{pol.get('_id')}: {exc}")
        await create_audit_log(
            self.db,
            event_type="retention_applied",
            entity_type="retention_engine",
            entity_id=None,
            transaction_id=None,
            user=actor,
            metadata={"archived": total_archived, "skipped_legal_hold": total_skipped_hold, "errors": errors[:20]},
        )
        return {
            "archived_count": total_archived,
            "skipped_legal_hold": total_skipped_hold,
            "errors": errors,
        }

    async def _run_retention_for_policy(self, policy_id: str, *, actor: dict) -> dict[str, Any]:
        pid = _oid(policy_id, label="policy_id")
        pol = await self.policies.find_one({"_id": pid})
        if pol is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Policy not found")
        return await self._archive_eligible_for_policy(pol, actor=actor, reason=f"Policy apply: {pol.get('policy_name')}")

    async def _archive_eligible_for_policy(
        self,
        pol: dict[str, Any],
        *,
        actor: dict | None,
        reason: str,
    ) -> dict[str, Any]:
        archived_count = 0
        skipped_legal_hold = 0
        skipped_policy = 0
        days = int(pol.get("retention_days") or 0)
        if days <= 0:
            return {"archived_count": 0, "skipped_legal_hold": 0, "skipped_policy": 0, "errors": []}
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        types = [str(t).upper() for t in (pol.get("document_types") or []) if t]
        if not types:
            types = list({"PO", "GRN", "WB", "INV"})
        match: dict[str, Any] = {
            **_visible_doc_filter(),
            "document_type": {"$in": types},
            "uploaded_at": {"$lte": cutoff},
            "$or": [{"legal_hold": {"$exists": False}}, {"legal_hold": False}],
        }
        errors: list[str] = []
        root = settings.upload_root
        proc_dir = root / "procurement"
        arch_root = root / "archive"
        arch_root.mkdir(parents=True, exist_ok=True)

        async for doc in self.docs.find(match):
            try:
                await self._archive_one_document(doc, pol, actor, reason, proc_dir, arch_root)
                archived_count += 1
            except Exception as exc:
                if "legal_hold" in str(exc).lower():
                    skipped_legal_hold += 1
                else:
                    errors.append(str(doc.get("_id")) + ": " + str(exc))

        if actor and archived_count:
            await create_audit_log(
                self.db,
                event_type="retention_applied",
                entity_type="retention_policy",
                entity_id=str(pol["_id"]),
                transaction_id=None,
                user=actor,
                metadata={"archived_count": archived_count, "policy_name": pol.get("policy_name")},
            )
            await AuditService.log_event(
                self.db,
                event_type="document_retention_applied",
                performed_by=actor,
                entity_type="retention_policy",
                entity_id=str(pol["_id"]),
                metadata={"archived_count": archived_count, "policy_name": pol.get("policy_name")},
                message="Retention policy applied to documents",
            )
        return {"archived_count": archived_count, "skipped_legal_hold": skipped_legal_hold, "skipped_policy": skipped_policy, "errors": errors}

    async def _archive_one_document(
        self,
        doc: dict[str, Any],
        pol: dict[str, Any],
        actor: dict | None,
        reason: str,
        proc_dir: Path,
        arch_root: Path,
    ) -> None:
        if doc.get("legal_hold"):
            raise RuntimeError("legal_hold")
        oid = doc["_id"]
        rel = str(doc.get("file_path") or "")
        if not rel:
            raise RuntimeError("missing file_path")
        src = (settings.upload_root.parent / Path(rel)).resolve()
        root = settings.upload_root.resolve()
        try:
            src.relative_to(root)
        except ValueError as exc:
            raise RuntimeError("invalid path") from exc
        if not src.is_file():
            raise RuntimeError("file missing")

        folder = uuid.uuid4().hex[:16]
        dest_dir = arch_root / folder
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / src.name
        shutil.move(str(src), str(dest))
        new_rel = f"{settings.UPLOAD_DIR}/archive/{folder}/{src.name}".replace("\\", "/")

        txn = await self.tx.find_one({"_id": doc["transaction_ref"]})
        tid = str(doc["transaction_ref"])
        public_tid = txn.get("transaction_id") if txn else None

        adoc = build_archived_document_doc(
            original_document_id=oid,
            transaction_mongo_id=tid,
            public_transaction_id=public_tid,
            file_name=str(doc.get("file_name") or src.name),
            original_name=str(doc.get("original_name") or ""),
            stored_relative_path=new_rel,
            archived_by_policy=pol.get("_id"),
            archive_reason=reason,
            restore_available=True,
            archived_by_user_id=str(actor.get("id") or "") if actor else "system",
        )
        ains = await self.archived.insert_one(adoc)

        await self.docs.update_one(
            {"_id": oid},
            {
                "$set": {
                    "lifecycle_status": "archived",
                    "archived_at": datetime.now(timezone.utc),
                    "archived_document_ref": ains.inserted_id,
                    "file_path": new_rel,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
        await create_audit_log(
            self.db,
            event_type="document_archived",
            entity_type="procurement_document",
            entity_id=str(oid),
            transaction_id=tid,
            user=actor,
            metadata={
                "document_name": doc.get("original_name"),
                "document_type": doc.get("document_type"),
                "policy_id": str(pol["_id"]),
                "archive_id": str(ains.inserted_id),
            },
        )

    async def restore_archived(self, archived_id: str, *, actor: dict) -> dict[str, Any]:
        aid = _oid(archived_id, label="archived_document_id")
        row = await self.archived.find_one({"_id": aid})
        if row is None or not row.get("restore_available", True):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Archive not found or not restorable")

        orig_id = row["original_document_id"]
        doc = await self.docs.find_one({"_id": orig_id})
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Original document missing")

        root = settings.upload_root
        rel = str(row.get("stored_relative_path") or "")
        src = (root.parent / Path(rel)).resolve()
        if not src.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Archived file missing on disk")

        proc_dir = root / "procurement"
        proc_dir.mkdir(parents=True, exist_ok=True)
        dest = proc_dir / Path(doc.get("file_name") or src.name).name
        shutil.move(str(src), str(dest))
        new_rel = f"{settings.UPLOAD_DIR}/procurement/{dest.name}".replace("\\", "/")

        now = datetime.now(timezone.utc)
        await self.docs.update_one(
            {"_id": orig_id},
            {
                "$set": {
                    "lifecycle_status": "active",
                    "file_path": new_rel,
                    "updated_at": now,
                },
                "$unset": {"archived_at": "", "archived_document_ref": ""},
            },
        )
        await self.archived.update_one({"_id": aid}, {"$set": {"restore_available": False, "restored_at": now}})
        tid = str(doc.get("transaction_ref") or row.get("transaction_id") or "")
        await create_audit_log(
            self.db,
            event_type="document_restored",
            entity_type="procurement_document",
            entity_id=str(orig_id),
            transaction_id=tid,
            user=actor,
            metadata={"archive_id": archived_id, "file_name": doc.get("original_name")},
        )
        return {"success": True, "document_id": str(orig_id), "file_path": new_rel}

    async def set_legal_hold(self, document_id: str, enabled: bool, *, actor: dict) -> dict[str, Any]:
        if actor.get("role") != "admin":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator only")
        did = _oid(document_id, label="document_id")
        doc = await self.docs.find_one({"_id": did, "status": "active"})
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        lifecycle = "under_legal_hold" if enabled else "active"
        await self.docs.update_one(
            {"_id": did},
            {"$set": {"legal_hold": enabled, "lifecycle_status": lifecycle, "updated_at": datetime.now(timezone.utc)}},
        )
        tid = str(doc.get("transaction_ref") or "")
        await create_audit_log(
            self.db,
            event_type="legal_hold_toggled" if enabled else "legal_hold_released",
            entity_type="procurement_document",
            entity_id=str(did),
            transaction_id=tid,
            user=actor,
            metadata={"enabled": enabled, "document_name": doc.get("original_name")},
        )
        return {"success": True, "document_id": str(did), "legal_hold": enabled, "lifecycle_status": lifecycle}

    async def governance_dashboard(self, user: dict) -> dict[str, Any]:
        active_policies = await self.policies.count_documents({"is_active": True})
        archived_docs = await self.archived.count_documents(
            {} if user.get("role") == "admin" else {"transaction_id": {"$in": list(await self._employee_txn_ids(user))}},
        )
        legal_hold_docs = await self.docs.count_documents({"legal_hold": True, "status": "active"})
        max_days = 365
        try:
            cur = self.policies.find({"is_active": True})
            async for p in cur:
                max_days = max(max_days, int(p.get("retention_days") or 365))
        except Exception:
            pass
        expiring_soon = await self.docs.count_documents(
            {
                **_visible_doc_filter(),
                "uploaded_at": {"$lte": datetime.now(timezone.utc) - timedelta(days=max(0, max_days - 30))},
                "legal_hold": {"$ne": True},
            },
        )
        return {
            "active_policies": active_policies,
            "archived_documents": archived_docs,
            "legal_hold_documents": legal_hold_docs,
            "expiring_soon": expiring_soon,
        }

