from __future__ import annotations

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.orgs import Organization
from app.models.users import User


class AIConversation(BaseDoc):
    org: Link[Organization]
    created_by: Link[User]
    title: str = Field(default="", max_length=200)
    workspace_id: str = Field(default="")

    class Settings:
        name = "ai_conversations"
        indexes = [
            [("org", 1), ("created_at", -1)],
        ]


class AIMessage(BaseDoc):
    org: Link[Organization]
    conversation: Link[AIConversation]
    sender: Indexed(str) = Field(description="user|assistant|system")
    content: str
    sources: list[dict] = Field(default_factory=list)  # citations/chunk refs

    class Settings:
        name = "ai_messages"
        indexes = [
            [("conversation", 1), ("created_at", 1)],
            [("org", 1), ("created_at", -1)],
        ]

