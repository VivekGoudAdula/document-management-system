from __future__ import annotations

from datetime import datetime

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc, utcnow
from app.models.orgs import Organization
from app.models.users import User


class AuditLog(BaseDoc):
    ts: datetime = Field(default_factory=utcnow)
    org: Link[Organization]
    user: Link[User] | None = None
    ip: str = Field(default="")
    action: Indexed(str) = Field()
    subject_type: str = Field(default="")
    subject_id: str = Field(default="")
    meta: dict = Field(default_factory=dict)

    class Settings:
        name = "audit_logs"
        indexes = [
            [("org", 1), ("ts", -1)],
            [("action", 1), ("ts", -1)],
            [("subject_id", 1), ("ts", -1)],
        ]

