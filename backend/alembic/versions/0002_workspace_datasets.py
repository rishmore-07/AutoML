"""Authenticated workspace and immutable dataset intake metadata."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0002_workspace_datasets"
down_revision = "0001_system_metadata"
branch_labels = None
depends_on = None


def timestamps():
    return [
        sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
        for name in ("created_at", "updated_at")
    ]


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("issuer", sa.String(512), nullable=False),
        sa.Column("subject", sa.Uuid(), nullable=False),
        sa.Column("upload_window", sa.DateTime(timezone=True)),
        sa.Column("upload_count", sa.Integer(), nullable=False),
        sa.Column("profile_window", sa.DateTime(timezone=True)),
        sa.Column("profile_count", sa.Integer(), nullable=False),
        *timestamps(),
        sa.UniqueConstraint("issuer", "subject", name="users_identity_unique"),
        schema="studio",
    )
    op.create_table(
        "projects",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "owner_id",
            sa.Uuid(),
            sa.ForeignKey("studio.users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("description", sa.String(1000), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        *timestamps(),
        sa.CheckConstraint("status IN ('active','deleting')", name="projects_status_valid"),
        schema="studio",
    )
    op.create_index(
        "projects_owner_created_idx", "projects", ["owner_id", "created_at"], schema="studio"
    )
    op.create_table(
        "datasets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "project_id",
            sa.Uuid(),
            sa.ForeignKey("studio.projects.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("storage_key", sa.Uuid(), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("checksum", sa.String(64)),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("processed_bytes", sa.BigInteger(), nullable=False),
        sa.Column("reserved_bytes", sa.BigInteger(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("row_count", sa.Integer()),
        sa.Column("column_count", sa.Integer()),
        sa.Column("columns", postgresql.JSONB()),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("error", sa.String(500)),
        sa.Column("target_column", sa.String(128)),
        sa.Column("task", sa.String(24)),
        sa.Column("intake_metrics", postgresql.JSONB()),
        *timestamps(),
        sa.UniqueConstraint("project_id", "checksum", name="datasets_project_checksum_unique"),
        sa.UniqueConstraint("storage_key", name="datasets_storage_key_unique"),
        sa.CheckConstraint(
            "status IN ('validating','ready_for_profiling','profiling','ready','failed','deleting')",
            name="datasets_status_valid",
        ),
        sa.CheckConstraint(
            "size_bytes >= 0 AND processed_bytes >= 0 AND reserved_bytes >= 0",
            name="datasets_sizes_nonnegative",
        ),
        schema="studio",
    )
    op.create_index(
        "datasets_project_created_idx", "datasets", ["project_id", "created_at"], schema="studio"
    )
    op.create_table(
        "dataset_profiles",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "dataset_id",
            sa.Uuid(),
            sa.ForeignKey("studio.datasets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("statistics", postgresql.JSONB(), nullable=False),
        *timestamps(),
        sa.UniqueConstraint("dataset_id", name="dataset_profiles_dataset_unique"),
        schema="studio",
    )


def downgrade():
    op.drop_table("dataset_profiles", schema="studio")
    op.drop_table("datasets", schema="studio")
    op.drop_table("projects", schema="studio")
    op.drop_table("users", schema="studio")
