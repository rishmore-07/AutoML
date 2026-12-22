"""Durable training queue, leases and attempt-scoped staging."""

import hashlib
import json

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0004_durable_training"
down_revision = "0003_training_engine"
branch_labels = None
depends_on = None
SCHEMA = "studio"


def upgrade():
    op.add_column("datasets", sa.Column("processed_checksum", sa.String(64)), schema=SCHEMA)
    op.drop_index("jobs_single_running_idx", table_name="jobs", schema=SCHEMA)
    op.drop_constraint("jobs_status_valid", "jobs", type_="check", schema=SCHEMA)
    op.alter_column("jobs", "deadline_at", nullable=True, schema=SCHEMA)
    columns = [
        sa.Column(
            "project_id", sa.Uuid(), sa.ForeignKey("studio.projects.id", ondelete="RESTRICT")
        ),
        sa.Column("owner_id", sa.Uuid(), sa.ForeignKey("studio.users.id", ondelete="RESTRICT")),
        sa.Column("job_type", sa.String(24)),
        sa.Column("effective_config", postgresql.JSONB()),
        sa.Column("config_checksum", sa.String(64)),
        sa.Column("dataset_version", sa.Integer()),
        sa.Column("dataset_checksum", sa.String(64)),
        sa.Column("parquet_checksum", sa.String(64)),
        sa.Column("idempotency_key", sa.String(128)),
        sa.Column("ready_at", sa.DateTime(timezone=True)),
        sa.Column("attempt_count", sa.Integer()),
        sa.Column("max_attempts", sa.Integer()),
        sa.Column("worker_id", sa.String(128)),
        sa.Column("attempt_id", sa.Uuid()),
        sa.Column("guard_id", sa.String(64)),
        *[
            sa.Column(name, sa.DateTime(timezone=True))
            for name in (
                "lease_expires_at",
                "heartbeat_at",
                "started_at",
                "completed_at",
                "cancellation_requested_at",
            )
        ],
        sa.Column("failure_code", sa.String(48)),
        sa.Column("failure_message", sa.String(500)),
        sa.Column("elapsed_seconds", sa.Integer()),
    ]
    for column in columns:
        op.add_column("jobs", column, schema=SCHEMA)
    connection = op.get_bind()
    rows = connection.execute(
        sa.text(
            "SELECT j.id, e.project_id, p.owner_id, e.config, e.provenance FROM studio.jobs j "
            "JOIN studio.experiments e ON e.id=j.experiment_id JOIN studio.projects p ON p.id=e.project_id"
        )
    ).mappings()
    for row in rows:
        config = json.dumps(row["config"], sort_keys=True, separators=(",", ":"), ensure_ascii=True)
        connection.execute(
            sa.text(
                "UPDATE studio.jobs SET project_id=:project, owner_id=:owner, job_type='training', "
                "effective_config=CAST(:config AS jsonb), config_checksum=:checksum, "
                "dataset_version=:version, dataset_checksum=:dataset_checksum, ready_at=created_at, "
                "attempt_count=1, max_attempts=1, elapsed_seconds=0, started_at=created_at, completed_at=updated_at, "
                "status=CASE WHEN status='running' THEN 'interrupted' ELSE status END, "
                "failure_code=CASE WHEN status='running' THEN 'LEGACY_INTERRUPTED' ELSE NULL END, "
                "stage=CASE WHEN status='running' THEN 'Interrupted during migration from local execution' ELSE stage END "
                "WHERE id=:id"
            ),
            {
                "id": row["id"],
                "project": row["project_id"],
                "owner": row["owner_id"],
                "config": config,
                "checksum": hashlib.sha256(config.encode()).hexdigest(),
                "version": row["provenance"]["dataset_version"],
                "dataset_checksum": row["provenance"]["dataset_checksum"],
            },
        )
    for name in (
        "project_id",
        "owner_id",
        "job_type",
        "effective_config",
        "config_checksum",
        "dataset_version",
        "dataset_checksum",
        "ready_at",
        "attempt_count",
        "max_attempts",
        "elapsed_seconds",
    ):
        op.alter_column("jobs", name, nullable=False, schema=SCHEMA)
    op.create_check_constraint(
        "jobs_status_valid",
        "jobs",
        "status IN ('queued','claimed','running','cancel_requested','retry_wait','completed','failed','cancelled','timed_out','interrupted')",
        schema=SCHEMA,
    )
    op.create_check_constraint(
        "jobs_attempt_bounds",
        "jobs",
        "attempt_count >= 0 AND max_attempts BETWEEN 1 AND 3 AND attempt_count <= max_attempts",
        schema=SCHEMA,
    )
    op.create_unique_constraint(
        "jobs_owner_idempotency_unique", "jobs", ["owner_id", "idempotency_key"], schema=SCHEMA
    )
    op.create_index(
        "jobs_single_running_idx",
        "jobs",
        ["slot"],
        unique=True,
        postgresql_where=sa.text("status IN ('claimed','running','cancel_requested')"),
        schema=SCHEMA,
    )
    for name, fields in (
        ("jobs_queue_idx", ["status", "ready_at", "created_at"]),
        ("jobs_lease_idx", ["status", "lease_expires_at"]),
        ("jobs_owner_status_idx", ["owner_id", "status"]),
        ("jobs_project_created_idx", ["project_id", "created_at"]),
    ):
        op.create_index(name, "jobs", fields, schema=SCHEMA)
    op.create_table(
        "job_attempts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "job_id", sa.Uuid(), sa.ForeignKey("studio.jobs.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("worker_id", sa.String(128), nullable=False),
        sa.Column("guard_id", sa.String(64), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("observations", postgresql.JSONB()),
        *[
            sa.Column(
                name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
            )
            for name in ("created_at", "updated_at")
        ],
        schema=SCHEMA,
    )
    op.create_index("job_attempts_job_idx", "job_attempts", ["job_id"], schema=SCHEMA)
    op.create_index("job_attempts_cleanup_idx", "job_attempts", ["status"], schema=SCHEMA)


def downgrade():
    op.drop_table("job_attempts", schema=SCHEMA)
    for name in (
        "jobs_single_running_idx",
        "jobs_queue_idx",
        "jobs_lease_idx",
        "jobs_owner_status_idx",
        "jobs_project_created_idx",
    ):
        op.drop_index(name, table_name="jobs", schema=SCHEMA)
    for name, kind in (
        ("jobs_owner_idempotency_unique", "unique"),
        ("jobs_attempt_bounds", "check"),
        ("jobs_status_valid", "check"),
    ):
        op.drop_constraint(name, "jobs", type_=kind, schema=SCHEMA)
    op.execute(
        "UPDATE studio.jobs SET status='interrupted' WHERE status NOT IN ('completed','failed','interrupted')"
    )
    op.execute("UPDATE studio.jobs SET deadline_at=COALESCE(deadline_at,updated_at)")
    op.alter_column("jobs", "deadline_at", nullable=False, schema=SCHEMA)
    op.create_check_constraint(
        "jobs_status_valid",
        "jobs",
        "status IN ('running','completed','failed','interrupted')",
        schema=SCHEMA,
    )
    op.create_index(
        "jobs_single_running_idx",
        "jobs",
        ["slot"],
        unique=True,
        postgresql_where=sa.text("status = 'running'"),
        schema=SCHEMA,
    )
    for name in (
        "project_id",
        "owner_id",
        "job_type",
        "effective_config",
        "config_checksum",
        "dataset_version",
        "dataset_checksum",
        "parquet_checksum",
        "idempotency_key",
        "ready_at",
        "attempt_count",
        "max_attempts",
        "worker_id",
        "attempt_id",
        "guard_id",
        "lease_expires_at",
        "heartbeat_at",
        "started_at",
        "completed_at",
        "cancellation_requested_at",
        "failure_code",
        "failure_message",
        "elapsed_seconds",
    ):
        op.drop_column("jobs", name, schema=SCHEMA)
    op.drop_column("datasets", "processed_checksum", schema=SCHEMA)
