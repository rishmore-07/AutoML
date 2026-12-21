from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.models.workspace import Timestamps


class Experiment(Timestamps, Base):
    __tablename__ = "experiments"
    __table_args__ = (
        Index("experiments_project_created_idx", "project_id", "created_at"),
        Index("experiments_dataset_idx", "dataset_id"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    project_id: Mapped[UUID] = mapped_column(ForeignKey("studio.projects.id", ondelete="RESTRICT"))
    dataset_id: Mapped[UUID] = mapped_column(ForeignKey("studio.datasets.id", ondelete="RESTRICT"))
    config: Mapped[dict] = mapped_column(JSONB)
    admission: Mapped[dict] = mapped_column(JSONB)
    provenance: Mapped[dict] = mapped_column(JSONB)


class Job(Timestamps, Base):
    __tablename__ = "jobs"
    __table_args__ = (
        UniqueConstraint("experiment_id", name="jobs_experiment_unique"),
        CheckConstraint("slot = 1", name="jobs_local_slot_valid"),
        CheckConstraint(
            "status IN ('running','completed','failed','interrupted')", name="jobs_status_valid"
        ),
        Index(
            "jobs_single_running_idx",
            "slot",
            unique=True,
            postgresql_where=text("status = 'running'"),
        ),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    experiment_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.experiments.id", ondelete="CASCADE")
    )
    status: Mapped[str] = mapped_column(String(24))
    slot: Mapped[int] = mapped_column(Integer, default=1)
    deadline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    stage: Mapped[str] = mapped_column(String(160))
    logs: Mapped[list] = mapped_column(JSONB)
    result: Mapped[dict | None] = mapped_column(JSONB)


class CandidateResult(Timestamps, Base):
    __tablename__ = "candidate_results"
    __table_args__ = (
        UniqueConstraint("job_id", "algorithm", name="candidate_results_algorithm_unique"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    job_id: Mapped[UUID] = mapped_column(ForeignKey("studio.jobs.id", ondelete="CASCADE"))
    algorithm: Mapped[str] = mapped_column(String(40))
    result: Mapped[dict] = mapped_column(JSONB)


class ModelVersion(Timestamps, Base):
    __tablename__ = "model_versions"
    __table_args__ = (UniqueConstraint("job_id", name="model_versions_job_unique"),)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    job_id: Mapped[UUID] = mapped_column(ForeignKey("studio.jobs.id", ondelete="CASCADE"))
    storage_key: Mapped[UUID] = mapped_column(Uuid, unique=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    metadata_json: Mapped[dict] = mapped_column(JSONB)
