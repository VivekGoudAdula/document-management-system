from typing import Literal

from pydantic import BaseModel, Field


class RetentionPolicyCreateRequest(BaseModel):
    policy_name: str = Field(..., min_length=1, max_length=200)
    document_types: list[str] = Field(default_factory=list)
    retention_days: int = Field(..., ge=1, le=36500)
    auto_archive: bool = True
    auto_delete: bool = False
    legal_hold_enabled: bool = True


class RetentionPolicyUpdateRequest(BaseModel):
    policy_name: str | None = None
    document_types: list[str] | None = None
    retention_days: int | None = Field(None, ge=1, le=36500)
    auto_archive: bool | None = None
    auto_delete: bool | None = None
    legal_hold_enabled: bool | None = None
    is_active: bool | None = None


class LegalHoldRequest(BaseModel):
    enabled: bool = True


class RetentionProcessResult(BaseModel):
    archived_count: int = 0
    skipped_legal_hold: int = 0
    skipped_policy: int = 0
    errors: list[str] = Field(default_factory=list)
