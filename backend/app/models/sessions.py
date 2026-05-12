from __future__ import annotations

from datetime import datetime

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.orgs import Organization
from app.models.users import User


class Session(BaseDoc):
    user: Link[User]
    org: Link[Organization]
    ip: str = Field(default="")
    user_agent: str = Field(default="")
    active: bool = True

    refresh_jti: Indexed(str) = Field(description="Current refresh token id (rotation).")
    refresh_expires_at: datetime

    class Settings:
        name = "sessions"
        indexes = [
            [("user", 1), ("org", 1), ("active", 1)],
            [("refresh_jti", 1)],
        ]

