from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer

from app.core.database import get_database
from app.core.security import decode_access_token
from app.models.user_model import normalize_role

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def get_current_user(token: str | None = Depends(oauth2_scheme)) -> dict:
    """Decode JWT, fetch the user from MongoDB, and return the user dict.

    Raises 401 for missing / invalid / expired tokens or missing user.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not token:
        raise credentials_exception

    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception

    user_id = payload.get("user_id")
    if not user_id:
        raise credentials_exception

    try:
        oid = ObjectId(user_id)
    except InvalidId:
        raise credentials_exception

    db = get_database()
    user = await db["users"].find_one({"_id": oid})
    if user is None or not user.get("is_active", True):
        raise credentials_exception

    nr = normalize_role(user.get("role"))
    if nr != user.get("role"):
        user = {**user, "role": nr}

    return user


def require_roles(*roles: str):
    """Require current user role to be one of the given roles."""

    allowed = frozenset(roles)

    async def _checker(current_user: dict = Depends(get_current_user)) -> dict:
        if current_user.get("role") not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user

    return _checker


async def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return current_user


async def require_employee(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user.get("role") != "employee":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Employee access required",
        )
    return current_user


# Backwards compatibility for imports during refactor
async def require_super_admin(current_user: dict = Depends(get_current_user)) -> dict:
    return await require_admin(current_user)


async def require_org_admin(current_user: dict = Depends(get_current_user)) -> dict:
    return await require_admin(current_user)
