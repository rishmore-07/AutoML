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
        Index(
            "jobs_experiment_training_unique",
            "experiment_id",
            unique=True,
            postgresql_where=text("job_type = 'training'"),
        ),
        CheckConstraint("job_type IN ('training','explanation')", name="jobs_type_valid"),
        UniqueConstraint("owner_id", "idempotency_key", name="jobs_owner_idempotency_unique"),
        CheckConstraint("slot = 1", name="jobs_local_slot_valid"),
        CheckConstraint(
            "status IN ('queued','claimed','running','cancel_requested','retry_wait','completed','failed','cancelled','timed_out','interrupted')",
            name="jobs_status_valid",
        ),
        CheckConstraint(
            "attempt_count >= 0 AND max_attempts BETWEEN 1 AND 3 AND attempt_count <= max_attempts",
            name="jobs_attempt_bounds",
        ),
        Index(
            "jobs_single_running_idx",
            "slot",
            unique=True,
            postgresql_where=text("status IN ('claimed','running','cancel_requested')"),
        ),
        Index("jobs_queue_idx", "status", "ready_at", "created_at"),
        Index("jobs_lease_idx", "status", "lease_expires_at"),
        Index("jobs_owner_status_idx", "owner_id", "status"),
        Index("jobs_project_created_idx", "project_id", "created_at"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    experiment_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.experiments.id", ondelete="CASCADE")
    )
    status: Mapped[str] = mapped_column(String(24))
    slot: Mapped[int] = mapped_column(Integer, default=1)
    project_id: Mapped[UUID] = mapped_column(ForeignKey("studio.projects.id", ondelete="RESTRICT"))
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("studio.users.id", ondelete="RESTRICT"))
    job_type: Mapped[str] = mapped_column(String(24), default="training")
    effective_config: Mapped[dict] = mapped_column(JSONB)
    config_checksum: Mapped[str] = mapped_column(String(64))
    dataset_version: Mapped[int] = mapped_column(Integer)
    dataset_checksum: Mapped[str] = mapped_column(String(64))
    parquet_checksum: Mapped[str | None] = mapped_column(String(64))
    idempotency_key: Mapped[str | None] = mapped_column(String(128))
    ready_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=2)
    worker_id: Mapped[str | None] = mapped_column(String(128))
    attempt_id: Mapped[UUID | None] = mapped_column(Uuid)
    guard_id: Mapped[str | None] = mapped_column(String(64))
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancellation_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failure_code: Mapped[str | None] = mapped_column(String(48))
    failure_message: Mapped[str | None] = mapped_column(String(500))
    elapsed_seconds: Mapped[int] = mapped_column(Integer, default=0)
    stage: Mapped[str] = mapped_column(String(160))
    logs: Mapped[list] = mapped_column(JSONB)
    result: Mapped[dict | None] = mapped_column(JSONB)
    trial_history: Mapped[list] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb")
    )


class TrainingAttempt(Timestamps, Base):
    __tablename__ = "job_attempts"
    __table_args__ = (
        Index("job_attempts_job_idx", "job_id"),
        Index("job_attempts_cleanup_idx", "status"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    job_id: Mapped[UUID] = mapped_column(ForeignKey("studio.jobs.id", ondelete="CASCADE"))
    worker_id: Mapped[str] = mapped_column(String(128))
    guard_id: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(24))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    observations: Mapped[dict | None] = mapped_column(JSONB)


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
