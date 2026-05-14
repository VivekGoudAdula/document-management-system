from fastapi import APIRouter, Depends, Request, status

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.core.permissions import permissions_for_role
from app.models.user_model import serialize_user
from app.schemas.auth_schema import LoginRequest, LoginResponse, MeResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def _service() -> AuthService:
    return AuthService(get_database())


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Authenticate and receive a JWT",
)
async def login(request: Request, payload: LoginRequest):
    ip = request.client.host if request.client else None
    return await _service().login(payload, client_ip=ip)


@router.post(
    "/logout",
    summary="Record audit logout (client should discard token)",
)
async def logout(request: Request, current_user: dict = Depends(get_current_user)):
    from app.models.user_model import serialize_user
    from app.services.audit_logger import create_audit_log

    ip = request.client.host if request.client else None
    u = serialize_user(current_user)
    await create_audit_log(
        get_database(),
        event_type="user_logout",
        entity_type="user",
        entity_id=u["id"],
        transaction_id=None,
        user=u,
        metadata={"ip_address": ip},
    )
    return {"success": True, "message": "Logged out"}


@router.get(
    "/me",
    response_model=MeResponse,
    summary="Get the currently authenticated user",
)
async def me(current_user: dict = Depends(get_current_user)):
    data = serialize_user(current_user)
    data["permissions"] = permissions_for_role(current_user.get("role", ""))
    return {"success": True, "user": data}
