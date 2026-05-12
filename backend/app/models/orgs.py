from __future__ import annotations

from beanie import Indexed
from pydantic import Field

from app.models.base import BaseDoc


class Organization(BaseDoc):
    name: Indexed(str) = Field(min_length=2, max_length=200)
    slug: Indexed(str) = Field(min_length=2, max_length=64)
    active: bool = True

    class Settings:
        name = "organizations"
        indexes = [
            [("slug", 1)],
        ]

