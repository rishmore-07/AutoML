"""Create the infrastructure metadata table."""

import sqlalchemy as sa

from alembic import op

revision = "0001_system_metadata"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "system_metadata",
        sa.Column("key", sa.String(length=128), primary_key=True),
        sa.Column("value", sa.String(length=2048), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("char_length(key) > 0", name="system_metadata_key_nonempty"),
        schema="studio",
    )


def downgrade() -> None:
    op.drop_table("system_metadata", schema="studio")
