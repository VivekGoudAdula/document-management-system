from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from beanie import Document, Indexed
from pydantic import EmailStr, Field


def utcnow() -> datetime:
    return datetime.now(tz=timezone.utc)


class User(Document):
    full_name: str = Field(min_length=2, max_length=200)
    email: Indexed(EmailStr)
    password_hash: str
    role: Literal["admin", "user"] = "user"
    created_at: datetime = Field(default_factory=utcnow)

    class Settings:
        name = "users"
        indexes = [
            [("email", 1)],
            [("created_at", -1)],
        ]

