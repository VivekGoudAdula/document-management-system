from __future__ import annotations

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.documents import Document
from app.models.orgs import Organization
from app.models.users import User


class Workflow(BaseDoc):
    org: Link[Organization]
    document: Link[Document]
    stage: Indexed(str) = Field(default="draft")  # draft|review|approval|compliance_check|archived
    sla_seconds: int | None = None
    assigned_roles: list[str] = Field(default_factory=list)
    assigned_users: list[str] = Field(default_factory=list)

    class Settings:
        name = "workflows"
        indexes = [
            [("org", 1), ("stage", 1), ("created_at", -1)],
            [("document", 1)],
        ]


class WorkflowAction(BaseDoc):
    org: Link[Organization]
    workflow: Link[Workflow]
    actor: Link[User] | None = None
    action: Indexed(str) = Field(description="comment|submit|approve|reject|escalate|route")
    from_stage: str = Field(default="")
    to_stage: str = Field(default="")
    comment: str = Field(default="")
    meta: dict = Field(default_factory=dict)

    class Settings:
        name = "workflow_actions"
        indexes = [
            [("workflow", 1), ("created_at", 1)],
            [("org", 1), ("created_at", -1)],
        ]

