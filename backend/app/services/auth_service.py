from datetime import datetime, timezone

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.permissions import permissions_for_role
from app.core.security import create_access_token, verify_password
from app.core.user_enrichment import ensure_user_department_linked
from app.models.user_model import normalize_role, serialize_user
from app.schemas.auth_schema import LoginRequest


class AuthService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.users = db["users"]

    async def login(self, payload: LoginRequest, *, client_ip: str | None = None) -> dict:
        from app.services.audit_service import AuditService

        email = payload.email.lower().strip()
        user = await self.users.find_one({"email": email})

        if user is None or not verify_password(payload.password, user["hashed_password"]):
            await AuditService.log_event(
                self.users.database,
                event_type="user_login",
                performed_by=None,
                entity_type="user",
                metadata={"email": email, "reason": "invalid_credentials"},
                status="failed",
                client_ip=client_ip,
            )
            await AuditService.log_event(
                self.users.database,
                event_type="security_access_denied",
                performed_by=None,
                entity_type="auth",
                metadata={"email": email, "reason": "invalid_credentials"},
                status="failed",
                client_ip=client_ip,
                message="Failed login attempt",
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid credentials",
            )

        if not user.get("is_active", True):
            await AuditService.log_event(
                self.users.database,
                event_type="user_login",
                performed_by=serialize_user(user),
                company_id=user.get("company_id"),
                department_id=user.get("department_id"),
                entity_type="user",
                entity_id=str(user["_id"]),
                status="failed",
                client_ip=client_ip,
                message="Login blocked — account disabled",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is disabled",
            )

        now = datetime.now(timezone.utc)
        await self.users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": now, "updated_at": now}})
        user = await self.users.find_one({"_id": user["_id"]})
        user = await ensure_user_department_linked(self.users.database, user)

        role = normalize_role(user.get("role"))
        perms = permissions_for_role(role)
        token = create_access_token(
            {
                "user_id": str(user["_id"]),
                "email": user["email"],
                "role": role,
            }
        )

        public = serialize_user(user)
        public["permissions"] = perms

        await AuditService.log_event(
            self.users.database,
            event_type="user_login",
            performed_by=public,
            company_id=user.get("company_id"),
            department_id=user.get("department_id"),
            entity_type="user",
            entity_id=str(user["_id"]),
            target_entity={"entity_type": "user", "entity_id": str(user["_id"]), "entity_name": public.get("full_name")},
            status="success",
            client_ip=client_ip,
            message="User logged in",
        )

        return {
            "success": True,
            "token": token,
            "user": public,
        }
