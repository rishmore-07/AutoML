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
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.models.workspace import Timestamps


class Conversation(Timestamps, Base):
    __tablename__ = "conversations"
    __table_args__ = (Index("conversations_scope_idx", "project_id", "owner_id", "updated_at"),)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("studio.users.id", ondelete="RESTRICT"))
    project_id: Mapped[UUID] = mapped_column(ForeignKey("studio.projects.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(80))


class Turn(Timestamps, Base):
    __tablename__ = "agent_turns"
    __table_args__ = (
        UniqueConstraint("conversation_id", "client_id", name="agent_turn_idempotency"),
        Index("agent_turns_history_idx", "conversation_id", "created_at"),
        Index("agent_turns_usage_idx", "created_at"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    conversation_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.conversations.id", ondelete="CASCADE")
    )
    client_id: Mapped[UUID] = mapped_column(Uuid)
    request_id: Mapped[str] = mapped_column(String(64))
    question: Mapped[str] = mapped_column(String(1600))
    answer: Mapped[str] = mapped_column(String(6000))
    context: Mapped[dict] = mapped_column(JSONB)
    evidence: Mapped[list] = mapped_column(JSONB)
    telemetry: Mapped[dict] = mapped_column(JSONB)
    provider_calls: Mapped[int] = mapped_column(Integer, default=0)


class Approval(Timestamps, Base):
    __tablename__ = "action_approvals"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','consumed','rejected','expired','superseded','failed')",
            name="agent_approval_status",
        ),
        CheckConstraint("action IN ('train','cancel','explain')", name="agent_approval_action"),
        Index("agent_approval_pending_idx", "conversation_id", "status", "expires_at"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    conversation_id: Mapped[UUID] = mapped_column(
        ForeignKey("studio.conversations.id", ondelete="CASCADE")
    )
    turn_id: Mapped[UUID] = mapped_column(ForeignKey("studio.agent_turns.id", ondelete="CASCADE"))
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("studio.users.id", ondelete="RESTRICT"))
    project_id: Mapped[UUID] = mapped_column(ForeignKey("studio.projects.id", ondelete="CASCADE"))
    action: Mapped[str] = mapped_column(String(20))
    payload: Mapped[dict] = mapped_column(JSONB)
    digest: Mapped[str] = mapped_column(String(64))
    admission: Mapped[dict] = mapped_column(JSONB)
    checkpoint: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[UUID | None] = mapped_column(ForeignKey("studio.users.id"))
    result: Mapped[dict | None] = mapped_column(JSONB)
