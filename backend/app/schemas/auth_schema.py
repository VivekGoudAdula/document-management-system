from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)


class UserPublic(BaseModel):
    id: str
    full_name: str
    email: EmailStr
    role: str
    company_id: str | None = None
    department: str = ""
    designation: str = ""
    is_active: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    last_login_at: Optional[datetime] = None
    permissions: list[str] = []


class LoginResponse(BaseModel):
    success: bool = True
    token: str
    user: UserPublic


class MeResponse(BaseModel):
    success: bool = True
    user: UserPublic


class ErrorResponse(BaseModel):
    success: bool = False
    message: str
