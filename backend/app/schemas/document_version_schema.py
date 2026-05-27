"""Pydantic schemas for document version APIs."""

from __future__ import annotations

from pydantic import BaseModel, Field


class DocumentVersionUploadForm(BaseModel):
    change_summary: str = Field(default="", max_length=2000)


class DocumentVersionRestoreRequest(BaseModel):
    change_summary: str = Field(default="Restored from previous version", max_length=2000)
