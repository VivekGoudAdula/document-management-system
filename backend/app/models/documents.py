from __future__ import annotations

from datetime import datetime

from beanie import Indexed, Link
from pydantic import Field

from app.models.base import BaseDoc
from app.models.orgs import Organization
from app.models.users import User


class Tag(BaseDoc):
    org: Link[Organization]
    name: Indexed(str)

    class Settings:
        name = "tags"
        indexes = [[("org", 1), ("name", 1)]]


class Document(BaseDoc):
    org: Link[Organization]
    uploader: Link[User]

    original_filename: str
    mime_type: str = Field(default="")
    size_bytes: int = 0
    checksum_sha256: Indexed(str) = Field(default="")

    storage_key: Indexed(str) = Field(description="Object key in S3/MinIO")
    status: Indexed(str) = Field(default="uploaded")  # uploaded|processing|ready|error|archived

    document_type: Indexed(str) = Field(default="unknown")
    ai_classification: dict = Field(default_factory=dict)  # {type, confidence, model, ...}
    tags: list[str] = Field(default_factory=list)

    workflow_status: Indexed(str) = Field(default="draft")

    class Settings:
        name = "documents"
        indexes = [
            [("org", 1), ("created_at", -1)],
            [("org", 1), ("document_type", 1), ("created_at", -1)],
            [("org", 1), ("workflow_status", 1), ("created_at", -1)],
        ]


class DocumentVersion(BaseDoc):
    org: Link[Organization]
    document: Link[Document]
    version: int = 1
    uploader: Link[User]
    change_summary: str = Field(default="", max_length=500)
    storage_key: str
    checksum_sha256: str = Field(default="")
    size_bytes: int = 0

    class Settings:
        name = "document_versions"
        indexes = [[("document", 1), ("version", -1)]]


class DocumentChunk(BaseDoc):
    org: Link[Organization]
    document: Link[Document]
    version: int = 1
    chunk_id: Indexed(str) = Field(description="Stable id for vector db references")
    page: int | None = None
    text: str
    metadata: dict = Field(default_factory=dict)
    embedding_id: str = Field(default="")  # qdrant point id or external id

    class Settings:
        name = "document_chunks"
        indexes = [
            [("document", 1), ("version", 1)],
            [("org", 1), ("created_at", -1)],
            [("chunk_id", 1)],
        ]


class DocumentRelationship(BaseDoc):
    org: Link[Organization]
    from_document_id: Indexed(str)
    to_document_id: Indexed(str)
    relationship_type: Indexed(str) = Field(description="po_to_invoice|contract_amendment|attachment|...")
    group_id: str = Field(default="")
    created_by: Link[User] | None = None
    created_at_override: datetime | None = None

    class Settings:
        name = "relationships"
        indexes = [
            [("org", 1), ("from_document_id", 1)],
            [("org", 1), ("to_document_id", 1)],
            [("org", 1), ("relationship_type", 1)],
        ]

