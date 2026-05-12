from __future__ import annotations

from datetime import datetime

from beanie import Indexed, Link
from pydantic import EmailStr, Field

from app.models.base import BaseDoc
from app.models.orgs import Organization


class User(BaseDoc):
    email: Indexed(EmailStr) = Field()
    full_name: str = Field(default="", max_length=200)
    password_hash: str = Field()
    org: Link[Organization]
    roles: list[str] = Field(default_factory=list)  # role slugs
    active: bool = True

    failed_login_attempts: int = 0
    lockout_until: datetime | None = None

    class Settings:
        name = "users"
        indexes = [
            [("email", 1), ("org", 1)],
        ]

