from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class CompanyCreateRequest(BaseModel):
    company_name: str = Field(..., min_length=1, max_length=200)
    company_code: str = Field(..., min_length=1, max_length=32)
    industry: str = Field(..., min_length=1, max_length=120)

    @field_validator("company_name", "company_code", "industry", mode="before")
    @classmethod
    def strip_fields(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v


class CompanyUpdateRequest(BaseModel):
    company_name: str | None = Field(None, min_length=1, max_length=200)
    industry: str | None = Field(None, min_length=1, max_length=120)


class CompanyOut(BaseModel):
    id: str
    company_name: str
    company_code: str
    industry: str
    is_active: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None
    employee_count: int = 0


class UserCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    role: str = Field(..., min_length=1, max_length=64)
    company_id: str | None = None
    department: str = Field("", max_length=120)
    designation: str = Field("", max_length=120)


class UserUpdateRequest(BaseModel):
    full_name: str | None = Field(None, min_length=1, max_length=120)
    role: str | None = Field(None, min_length=1, max_length=64)
    company_id: str | None = None
    department: str | None = Field(None, max_length=120)
    designation: str | None = Field(None, max_length=120)


class ResetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=8, max_length=128)


class AdminStatsResponse(BaseModel):
    success: bool = True
    total_companies: int
    total_employees: int
    active_workflows: int
    total_documents: int
    total_procurement_transactions: int = 0
