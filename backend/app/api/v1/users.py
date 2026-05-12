from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.models.user import User
from app.schemas.auth import UserResponse
from app.utils.auth import get_current_user


router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
async def me(user=Depends(get_current_user)):
    return UserResponse(id=str(user.id), full_name=user.full_name, email=user.email, role=user.role)


@router.get("/{user_id}", response_model=UserResponse)
async def get_user(user_id: str, current=Depends(get_current_user)):
    if current.role != "admin" and str(current.id) != user_id:
        raise HTTPException(status_code=403, detail="Not allowed")
    user = await User.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return UserResponse(id=str(user.id), full_name=user.full_name, email=user.email, role=user.role)

