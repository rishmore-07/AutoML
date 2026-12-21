"""Immutable experiments, local training executions and model artifacts."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0003_training_engine"
down_revision = "0002_workspace_datasets"
branch_labels = None
depends_on = None


def timestamps():
    return [
        sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
        for name in ("created_at", "updated_at")
    ]


def foreign(name, table, ondelete):
    return sa.Column(
        name, sa.Uuid(), sa.ForeignKey(f"studio.{table}.id", ondelete=ondelete), nullable=False
    )


def data(name, nullable=False):
    return sa.Column(name, postgresql.JSONB(), nullable=nullable)


def upgrade():
    op.create_table(
        "experiments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        foreign("project_id", "projects", "RESTRICT"),
        foreign("dataset_id", "datasets", "RESTRICT"),
        data("config"),
        data("admission"),
        data("provenance"),
        *timestamps(),
        schema="studio",
    )
    op.create_index(
        "experiments_project_created_idx",
        "experiments",
        ["project_id", "created_at"],
        schema="studio",
    )
    op.create_index("experiments_dataset_idx", "experiments", ["dataset_id"], schema="studio")
    op.create_table(
        "jobs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        foreign("experiment_id", "experiments", "CASCADE"),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("slot", sa.Integer(), nullable=False),
        sa.Column("deadline_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("stage", sa.String(160), nullable=False),
        data("logs"),
        data("result", True),
        *timestamps(),
        sa.UniqueConstraint("experiment_id", name="jobs_experiment_unique"),
        sa.CheckConstraint("slot = 1", name="jobs_local_slot_valid"),
        sa.CheckConstraint(
            "status IN ('running','completed','failed','interrupted')", name="jobs_status_valid"
        ),
        schema="studio",
    )
    op.create_index(
        "jobs_single_running_idx",
        "jobs",
        ["slot"],
        unique=True,
        postgresql_where=sa.text("status = 'running'"),
        schema="studio",
    )
    op.create_table(
        "candidate_results",
        sa.Column("id", sa.Uuid(), primary_key=True),
        foreign("job_id", "jobs", "CASCADE"),
        sa.Column("algorithm", sa.String(40), nullable=False),
        data("result"),
        *timestamps(),
        sa.UniqueConstraint("job_id", "algorithm", name="candidate_results_algorithm_unique"),
        schema="studio",
    )
    op.create_table(
        "model_versions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        foreign("job_id", "jobs", "CASCADE"),
        sa.Column("storage_key", sa.Uuid(), nullable=False, unique=True),
        sa.Column("version", sa.Integer(), nullable=False),
        data("metadata_json"),
        *timestamps(),
        sa.UniqueConstraint("job_id", name="model_versions_job_unique"),
        schema="studio",
    )


def downgrade():
    for table in ("model_versions", "candidate_results", "jobs", "experiments"):
        op.drop_table(table, schema="studio")
