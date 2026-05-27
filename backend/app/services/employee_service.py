from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.security import hash_password, verify_password
from app.core.tenancy import apply_department_scope, user_department_oid


class EmployeeService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.db = db
        self.users = db["users"]
        self.proc = db["procurement_transactions"]
        self.pdocs = db["procurement_documents"]

    def _procurement_match(self, user_oid: ObjectId) -> dict:
        return {
            "$or": [
                {"assigned_employee_ids": {"$exists": False}},
                {"assigned_employee_ids": {"$size": 0}},
                {"assigned_employee_ids": user_oid},
            ]
        }

    async def dashboard(self, *, user_id: str, user: dict | None = None) -> dict:
        try:
            uid = ObjectId(user_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user") from exc

        urow = user
        if urow is None:
            urow = await self.users.find_one({"_id": uid}) or {}

        doc_filt = apply_department_scope(urow, {"status": "active"})
        dms_docs = self.db["documents"]
        repo_uploads = await dms_docs.count_documents({**doc_filt, "uploaded_by": uid})

        uploads = await self.pdocs.count_documents({"uploaded_by": uid, "status": "active"})
        uploads += repo_uploads
        assigned_tx = await self.proc.count_documents(self._procurement_match(uid))

        recent_cursor = self.pdocs.find({"uploaded_by": uid, "status": "active"}).sort("_id", -1).limit(5)
        dept_label = ""
        did = user_department_oid(urow)
        if did:
            dept = await self.db["departments"].find_one({"_id": did})
            dept_label = (dept or {}).get("name") or ""
        recent = []
        async for d in recent_cursor:
            recent.append(
                {
                    "id": str(d["_id"]),
                    "original_name": d.get("original_name"),
                    "uploaded_at": d.get("uploaded_at"),
                }
            )

        return {
            "my_uploads": uploads,
            "pending_tasks": await self._pending_workflow_tasks(user_id),
            "assigned_transactions": assigned_tx,
            "recent_documents": recent,
            "department": dept_label,
            "department_id": str(did) if did else None,
        }

    async def _pending_workflow_tasks(self, user_id: str) -> int:
        try:
            from app.services.workflow_service import WorkflowService

            return await WorkflowService(self.db).count_pending_tasks_for_user(user_id)
        except Exception:
            return 0

    async def change_password(self, *, user_id: str, current_password: str, new_password: str) -> None:
        try:
            oid = ObjectId(user_id)
        except InvalidId as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user") from exc
        user = await self.users.find_one({"_id": oid})
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if not verify_password(current_password, user.get("hashed_password", "")):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
        await self.users.update_one(
            {"_id": oid},
            {"$set": {"hashed_password": hash_password(new_password), "updated_at": datetime.now(timezone.utc)}},
        )
