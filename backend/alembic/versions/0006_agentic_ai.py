"""Private conversations, bounded turn evidence and single-use action approvals."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "0006_agentic_ai"
down_revision = "0005_advanced_automl"
branch_labels = None
depends_on = None
SCHEMA = "studio"


def common():
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    ]


def scope():
    return [
        sa.Column(
            "owner_id",
            sa.Uuid(),
            sa.ForeignKey("studio.users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "project_id",
            sa.Uuid(),
            sa.ForeignKey("studio.projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
    ]


def conversation_ref():
    return sa.Column(
        "conversation_id",
        sa.Uuid(),
        sa.ForeignKey("studio.conversations.id", ondelete="CASCADE"),
        nullable=False,
    )


def upgrade():
    op.create_table(
        "conversations",
        *common(),
        *scope(),
        sa.Column("title", sa.String(80), nullable=False),
        schema=SCHEMA,
    )
    op.create_index(
        "conversations_scope_idx",
        "conversations",
        ["project_id", "owner_id", "updated_at"],
        schema=SCHEMA,
    )
    op.create_table(
        "agent_turns",
        *common(),
        conversation_ref(),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.String(64), nullable=False),
        sa.Column("question", sa.String(1600), nullable=False),
        sa.Column("answer", sa.String(6000), nullable=False),
        *[
            sa.Column(name, JSONB(), nullable=False)
            for name in ("context", "evidence", "telemetry")
        ],
        sa.Column("provider_calls", sa.Integer(), nullable=False),
        sa.UniqueConstraint("conversation_id", "client_id", name="agent_turn_idempotency"),
        schema=SCHEMA,
    )
    op.create_index(
        "agent_turns_history_idx", "agent_turns", ["conversation_id", "created_at"], schema=SCHEMA
    )
    op.create_index("agent_turns_usage_idx", "agent_turns", ["created_at"], schema=SCHEMA)
    op.create_table(
        "action_approvals",
        *common(),
        *scope(),
        conversation_ref(),
        sa.Column(
            "turn_id",
            sa.Uuid(),
            sa.ForeignKey("studio.agent_turns.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("action", sa.String(20), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        *[
            sa.Column(name, JSONB(), nullable=False)
            for name in ("payload", "admission", "checkpoint")
        ],
        sa.Column("result", JSONB()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True)),
        sa.Column("decided_by", sa.Uuid(), sa.ForeignKey("studio.users.id")),
        sa.CheckConstraint(
            "status IN ('pending','consumed','rejected','expired','superseded','failed')",
            name="agent_approval_status",
        ),
        sa.CheckConstraint("action IN ('train','cancel','explain')", name="agent_approval_action"),
        schema=SCHEMA,
    )
    op.create_index(
        "agent_approval_pending_idx",
        "action_approvals",
        ["conversation_id", "status", "expires_at"],
        schema=SCHEMA,
    )


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT EXISTS (SELECT 1 FROM studio.conversations)"))
        .scalar()
    ):
        raise RuntimeError("Downgrade would discard conversation and approval history.")
    for table in ("action_approvals", "agent_turns", "conversations"):
        op.drop_table(table, schema=SCHEMA)
