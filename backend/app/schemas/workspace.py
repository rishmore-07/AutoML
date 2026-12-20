from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class UserResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: datetime


class ProjectInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=3, max_length=80)
    description: str = Field(default="", max_length=500)


class ProjectPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str | None = Field(default=None, min_length=3, max_length=80)
    description: str | None = Field(default=None, max_length=500)

    @field_validator("name", "description", mode="before")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("Null edits are not supported.")
        return value


class ProjectResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    description: str
    status: str
    created_at: datetime
    updated_at: datetime


class ProjectPage(BaseModel):
    items: list[ProjectResult]
    total: int
    offset: int
    limit: int


class DatasetResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    project_id: UUID
    filename: str
    checksum: str | None
    version: int
    size_bytes: int
    processed_bytes: int
    row_count: int | None
    column_count: int | None
    columns: list[dict] | None
    status: str
    error: str | None
    target_column: str | None
    task: str | None
    intake_metrics: dict | None
    created_at: datetime
    updated_at: datetime


class DatasetPage(BaseModel):
    items: list[DatasetResult]
    total: int
    offset: int
    limit: int


class ProfileResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    dataset_id: UUID
    schema_version: int
    statistics: dict
    created_at: datetime
    updated_at: datetime


class TargetInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    column: str = Field(min_length=1, max_length=128)
    task: Literal["classification", "regression"]
