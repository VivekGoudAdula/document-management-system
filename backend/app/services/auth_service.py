from datetime import datetime, timezone

from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.core.permissions import permissions_for_role
from app.core.security import create_access_token, verify_password
from app.models.user_model import normalize_role, serialize_user
from app.schemas.auth_schema import LoginRequest


class AuthService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.users = db["users"]

    async def login(self, payload: LoginRequest, *, client_ip: str | None = None) -> dict:
        from app.services.audit_logger import create_audit_log

        email = payload.email.lower().strip()
        user = await self.users.find_one({"email": email})

        if user is None or not verify_password(payload.password, user["hashed_password"]):
            await create_audit_log(
                self.users.database,
                event_type="user_login",
                entity_type="user",
                entity_id=None,
                transaction_id=None,
                user=None,
                metadata={"email": email, "ip_address": client_ip},
                status="failed",
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid credentials",
            )

        if not user.get("is_active", True):
            await create_audit_log(
                self.users.database,
                event_type="user_login",
                entity_type="user",
                entity_id=str(user["_id"]),
                transaction_id=None,
                user=serialize_user(user),
                metadata={"ip_address": client_ip},
                status="failed",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is disabled",
            )

        now = datetime.now(timezone.utc)
        await self.users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": now, "updated_at": now}})
        user = await self.users.find_one({"_id": user["_id"]})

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

        await create_audit_log(
            self.users.database,
            event_type="user_login",
            entity_type="user",
            entity_id=str(user["_id"]),
            transaction_id=None,
            user=public,
            metadata={"ip_address": client_ip},
            status="success",
        )

        return {
            "success": True,
            "token": token,
            "user": public,
        }
