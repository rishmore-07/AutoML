"""Durable trial observations and independently queued explanations."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "0005_advanced_automl"
down_revision = "0004_durable_training"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "jobs",
        sa.Column("trial_history", JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")),
        schema="studio",
    )
    op.drop_constraint("jobs_experiment_unique", "jobs", type_="unique", schema="studio")
    op.create_index(
        "jobs_experiment_training_unique",
        "jobs",
        ["experiment_id"],
        unique=True,
        postgresql_where=sa.text("job_type = 'training'"),
        schema="studio",
    )
    op.create_check_constraint(
        "jobs_type_valid",
        "jobs",
        "job_type IN ('training','explanation')",
        schema="studio",
    )


def downgrade():
    connection = op.get_bind()
    if connection.execute(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM studio.jobs WHERE job_type='explanation' OR trial_history <> '[]'::jsonb)"
        )
    ).scalar():
        raise RuntimeError("Downgrade would lose Phase 5 execution history.")
    op.drop_constraint("jobs_type_valid", "jobs", type_="check", schema="studio")
    op.drop_index("jobs_experiment_training_unique", table_name="jobs", schema="studio")
    op.create_unique_constraint(
        "jobs_experiment_unique", "jobs", ["experiment_id"], schema="studio"
    )
    op.drop_column("jobs", "trial_history", schema="studio")
