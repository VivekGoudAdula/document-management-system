from __future__ import annotations

from fastapi import APIRouter, Depends

from app.schemas.auth import AuthResponse, LoginRequest, SignupRequest, UserResponse
from app.services.auth_service import AuthService, get_auth_service
from app.utils.auth import get_current_user


router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup", response_model=AuthResponse)
async def signup(payload: SignupRequest, auth: AuthService = Depends(get_auth_service)):
    token, user = await auth.signup(
        full_name=payload.full_name,
        email=str(payload.email).lower(),
        password=payload.password,
        role=payload.role,
    )
    return AuthResponse(
        access_token=token,
        user=UserResponse(id=str(user.id), full_name=user.full_name, email=user.email, role=user.role),
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, auth: AuthService = Depends(get_auth_service)):
    token, user = await auth.login(email=str(payload.email).lower(), password=payload.password)
    return AuthResponse(
        access_token=token,
        user=UserResponse(id=str(user.id), full_name=user.full_name, email=user.email, role=user.role),
    )


@router.get("/me", response_model=UserResponse)
async def me(user=Depends(get_current_user)):
    return UserResponse(id=str(user.id), full_name=user.full_name, email=user.email, role=user.role)

