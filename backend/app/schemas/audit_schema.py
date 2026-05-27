from typing import Literal

from pydantic import BaseModel, Field


class AuditLogQuery(BaseModel):
    page: int = Field(1, ge=1)
    page_size: int = Field(25, ge=1, le=200)
    event_type: str | None = None
    event_category: str | None = None
    user_id: str | None = None
    department_id: str | None = None
    document_type: str | None = None
    document_id: str | None = None
    transaction_id: str | None = None
    status: str | None = None
    date_from: str | None = Field(None, description="YYYY-MM-DD")
    date_to: str | None = Field(None, description="YYYY-MM-DD")
    sort: Literal["timestamp_desc", "timestamp_asc"] = "timestamp_desc"
