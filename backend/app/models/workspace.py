from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class User(Timestamps, Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("issuer", "subject", name="users_identity_unique"),)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    issuer: Mapped[str] = mapped_column(String(512), nullable=False)
    subject: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    upload_window: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    upload_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    profile_window: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    profile_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Project(Timestamps, Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("projects_owner_created_idx", "owner_id", "created_at"),
        CheckConstraint("status IN ('active','deleting')", name="projects_status_valid"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    owner_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.users.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")


class Dataset(Timestamps, Base):
    __tablename__ = "datasets"
    __table_args__ = (
        Index("datasets_project_created_idx", "project_id", "created_at"),
        UniqueConstraint("project_id", "checksum", name="datasets_project_checksum_unique"),
        UniqueConstraint("storage_key", name="datasets_storage_key_unique"),
        CheckConstraint(
            "status IN ('validating','ready_for_profiling','profiling','ready','failed','deleting')",
            name="datasets_status_valid",
        ),
        CheckConstraint(
            "size_bytes >= 0 AND processed_bytes >= 0 AND reserved_bytes >= 0",
            name="datasets_sizes_nonnegative",
        ),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    project_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.projects.id", ondelete="RESTRICT"), nullable=False
    )
    storage_key: Mapped[UUID] = mapped_column(Uuid, nullable=False, default=uuid4)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    checksum: Mapped[str | None] = mapped_column(String(64))
    processed_checksum: Mapped[str | None] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    processed_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    reserved_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    row_count: Mapped[int | None] = mapped_column(Integer)
    column_count: Mapped[int | None] = mapped_column(Integer)
    columns: Mapped[list | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(24), default="validating", nullable=False)
    error: Mapped[str | None] = mapped_column(String(500))
    target_column: Mapped[str | None] = mapped_column(String(128))
    task: Mapped[str | None] = mapped_column(String(24))
    intake_metrics: Mapped[dict | None] = mapped_column(JSONB)


class DatasetProfile(Timestamps, Base):
    __tablename__ = "dataset_profiles"
    __table_args__ = (UniqueConstraint("dataset_id", name="dataset_profiles_dataset_unique"),)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    dataset_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.datasets.id", ondelete="CASCADE"), nullable=False
    )
    schema_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    statistics: Mapped[dict] = mapped_column(JSONB, nullable=False)
