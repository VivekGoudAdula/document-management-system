from __future__ import annotations

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.orgs import Organization
from app.models.users import User


class Notification(BaseDoc):
    org: Link[Organization]
    user: Link[User]
    type: Indexed(str) = Field(default="info")  # info|workflow|retention|ai|security
    title: str = Field(default="", max_length=200)
    body: str = Field(default="")
    read: bool = False
    meta: dict = Field(default_factory=dict)

    class Settings:
        name = "notifications"
        indexes = [[("user", 1), ("read", 1), ("created_at", -1)]]

