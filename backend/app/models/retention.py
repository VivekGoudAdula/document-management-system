from __future__ import annotations

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.orgs import Organization


class RetentionPolicy(BaseDoc):
    org: Link[Organization]
    document_type: Indexed(str) = Field(default="*")
    retention_days: int = Field(default=365, ge=1)
    legal_hold_enabled: bool = False
    active: bool = True

    class Settings:
        name = "retention_policies"
        indexes = [
            [("org", 1), ("document_type", 1)],
            [("org", 1), ("active", 1)],
        ]

