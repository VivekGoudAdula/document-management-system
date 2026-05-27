from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer

from app.core.database import get_database
from app.core.security import decode_access_token
from app.core.tenancy import user_role
from app.core.user_enrichment import ensure_user_department_linked
from app.models.user_model import EnterpriseRole, normalize_role, serialize_user

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def get_current_user(token: str | None = Depends(oauth2_scheme)) -> dict:
    """Decode JWT, fetch the user from MongoDB, and return the user dict."""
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

    user = await ensure_user_department_linked(db, user)

    nr = normalize_role(user.get("role"))
    if nr != user.get("role"):
        user = {**user, "role": nr}

    serialized = serialize_user(user)
    user.update(serialized)
    return user


def require_roles(*roles: str):
    """Require current user role to be one of the given roles."""
    allowed = frozenset(roles)

    async def _checker(current_user: dict = Depends(get_current_user)) -> dict:
        if user_role(current_user) not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user

    return _checker


async def require_super_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if user_role(current_user) != EnterpriseRole.SUPER_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform owner access required",
        )
    return current_user


async def require_company_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if user_role(current_user) != EnterpriseRole.COMPANY_ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Company administrator access required",
        )
    return current_user


async def require_company_admin_or_super(current_user: dict = Depends(get_current_user)) -> dict:
    role = user_role(current_user)
    if role not in (EnterpriseRole.SUPER_ADMIN.value, EnterpriseRole.COMPANY_ADMIN.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return current_user


async def require_department_poc(current_user: dict = Depends(get_current_user)) -> dict:
    if user_role(current_user) != EnterpriseRole.DEPARTMENT_POC.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Department POC access required",
        )
    return current_user


async def require_operational_user(current_user: dict = Depends(get_current_user)) -> dict:
    """Department POC or employee — workspace portal."""
    role = user_role(current_user)
    if role not in (EnterpriseRole.DEPARTMENT_POC.value, EnterpriseRole.EMPLOYEE.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Workspace access required",
        )
    return current_user


# Backwards compatibility aliases
async def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    return await require_company_admin_or_super(current_user)


async def require_org_admin(current_user: dict = Depends(get_current_user)) -> dict:
    return await require_company_admin_or_super(current_user)


async def require_employee(current_user: dict = Depends(get_current_user)) -> dict:
    return await require_operational_user(current_user)
