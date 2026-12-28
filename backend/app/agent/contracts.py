from datetime import datetime
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field

from app.training.contracts import ExperimentConfig

Intent = Literal[
    "overview",
    "quality",
    "target",
    "task",
    "metric",
    "algorithms",
    "train",
    "optimise",
    "status",
    "cancel",
    "results",
    "compare",
    "explain",
    "summary",
    "general",
    "unsupported",
    "clarify",
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ConversationInput(Strict):
    title: str = Field(default="Data science conversation", min_length=1, max_length=80)


class MessageInput(Strict):
    text: str = Field(min_length=1, max_length=1600)
    client_id: UUID = Field(default_factory=uuid4)
    dataset_id: UUID | None = None
    experiment_id: UUID | None = None


class Route(Strict):
    intent: Intent


class Evidence(Strict):
    kind: Literal["dataset", "experiment", "model", "job", "explanation", "admission"]
    id: UUID
    label: str = Field(max_length=300)
    href: str = Field(max_length=240)
    facts: dict = Field(default_factory=dict)


class Decision(Strict):
    digest: str = Field(pattern=r"^[0-9a-f]{64}$")


class Modification(Decision):
    configuration: ExperimentConfig


class ApprovalView(Strict):
    id: UUID
    action: Literal["train", "cancel", "explain"]
    status: str
    payload: dict
    digest: str
    admission: dict
    expires_at: datetime
    result: dict | None


class TurnView(Strict):
    id: UUID
    client_id: UUID
    request_id: str
    question: str
    answer: str
    evidence: list[Evidence]
    telemetry: dict
    approvals: list[ApprovalView]
    created_at: datetime


class ConversationView(Strict):
    id: UUID
    title: str
    updated_at: datetime
