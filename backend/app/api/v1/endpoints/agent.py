import asyncio
import re
from datetime import UTC, timedelta
from time import perf_counter
from uuid import UUID

from fastapi import APIRouter, Query, Request
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import SQLAlchemyError

from app.agent import approvals, graph
from app.agent.contracts import (
    ApprovalView,
    ConversationInput,
    ConversationView,
    Decision,
    MessageInput,
    Modification,
    TurnView,
)
from app.agent.provider import availability
from app.agent.tools import Proposal, Tools
from app.api.v1.endpoints import training
from app.api.v1.endpoints.workspace import Actor, Db, lock_user, not_found, project_for
from app.core.exceptions import DomainError
from app.models.agent import Approval, Conversation, Turn
from app.models.training import Experiment
from app.models.workspace import Dataset
from app.training.queue import configuration_checksum, database_now

router = APIRouter(prefix="/projects/{project_id}/assistant", tags=["assistant"])
C = "/conversations/{conversation_id}"
A = C + "/approvals/{approval_id}"


def redact(value):
    return re.sub(
        r"(?i)(?:bearer\s+|(?:password|token|api[_ -]?key|secret)\s*[:=]\s*)\S+"
        r"|(?:AIza|sk-|eyJ|ghp_)[\w.-]+|[\w.+-]+@[\w.-]+\.\w+|(?:[a-z]:\\|/(?:home|Users|etc)/)\S+",
        "[redacted]",
        value,
    )


async def conversation_for(session, user, project_id, conversation_id, lock=False):
    await project_for(session, user, project_id)
    query = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.owner_id == user.id,
        Conversation.project_id == project_id,
    )
    conversation = await session.scalar(query.with_for_update() if lock else query)
    if not conversation:
        raise not_found()
    return conversation


async def approval_for(session, user, project_id, conversation_id, approval_id, lock=False):
    await conversation_for(session, user, project_id, conversation_id)
    query = select(Approval).where(
        Approval.id == approval_id,
        Approval.conversation_id == conversation_id,
        Approval.owner_id == user.id,
        Approval.project_id == project_id,
    )
    record = await session.scalar(query.with_for_update() if lock else query)
    if not record:
        raise not_found()
    return record


def view(record, now):
    result = ApprovalView.model_validate(record, from_attributes=True)
    if result.status == "pending" and result.expires_at <= now:
        result.status = "expired"
    return result


async def history(session, turns):
    records = (
        await session.scalars(
            select(Approval)
            .where(Approval.turn_id.in_([turn.id for turn in turns]))
            .order_by(Approval.created_at)
        )
    ).all()
    now = await database_now(session)
    for turn in turns:
        if turn.telemetry["status"] == "running" and now - turn.created_at > timedelta(seconds=45):
            turn.telemetry = {**turn.telemetry, "status": "interrupted", "error": "run_interrupted"}
            turn.answer = "This request was interrupted. Submit a new question."
    return [
        TurnView.model_validate(
            {
                **{
                    name: getattr(turn, name)
                    for name in TurnView.model_fields
                    if name not in {"approvals", "telemetry"}
                },
                "telemetry": {k: v for k, v in turn.telemetry.items() if k != "fingerprint"},
                "approvals": [view(record, now) for record in records if record.turn_id == turn.id],
            }
        )
        for turn in turns
    ]


@router.get("/status")
async def status(project_id: UUID, request: Request, session: Db, user: Actor):
    await project_for(session, user, project_id)
    settings = request.app.state.settings
    datasets = (
        await session.scalars(
            select(Dataset)
            .where(Dataset.project_id == project_id, Dataset.status == "ready")
            .order_by(Dataset.created_at.desc())
            .limit(20)
        )
    ).all()
    experiments = (
        await session.scalars(
            select(Experiment)
            .where(Experiment.project_id == project_id)
            .order_by(Experiment.created_at.desc())
            .limit(20)
        )
    ).all()
    return {
        "provider": availability(settings),
        "model": settings.ai_model if settings.ai_provider == "gemini" else None,
        "datasets": [{"id": d.id, "name": d.filename, "version": d.version} for d in datasets],
        "experiments": [{"id": e.id, "name": e.config["name"]} for e in experiments],
    }


@router.post("/conversations", status_code=201, response_model=ConversationView)
async def create(project_id: UUID, body: ConversationInput, session: Db, user: Actor):
    await lock_user(session, user)
    await project_for(session, user, project_id, lock=True)
    count = await session.scalar(
        select(func.count()).select_from(Conversation).where(Conversation.owner_id == user.id)
    )
    if count >= 20:
        raise DomainError(
            429, "CONVERSATION_LIMIT", "The account has reached its conversation limit."
        )
    conversation = Conversation(
        project_id=project_id, owner_id=user.id, title=redact(body.title)[:80]
    )
    session.add(conversation)
    await session.commit()
    await session.refresh(conversation)
    return conversation


@router.get("/conversations", response_model=list[ConversationView])
async def conversations(
    project_id: UUID, session: Db, user: Actor, offset: int = Query(0, ge=0, le=100)
):
    await project_for(session, user, project_id)
    return (
        await session.scalars(
            select(Conversation)
            .where(Conversation.owner_id == user.id, Conversation.project_id == project_id)
            .order_by(Conversation.updated_at.desc())
            .offset(offset)
            .limit(20)
        )
    ).all()


@router.get(C, response_model=ConversationView)
async def read(project_id: UUID, conversation_id: UUID, session: Db, user: Actor):
    return await conversation_for(session, user, project_id, conversation_id)


@router.get(C + "/messages", response_model=list[TurnView])
async def messages(
    project_id: UUID,
    conversation_id: UUID,
    session: Db,
    user: Actor,
    offset: int = Query(0, ge=0, le=100),
    limit: int = Query(20, ge=1, le=25),
):
    await conversation_for(session, user, project_id, conversation_id)
    turns = (
        await session.scalars(
            select(Turn)
            .where(Turn.conversation_id == conversation_id)
            .order_by(Turn.created_at.desc(), Turn.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return await history(session, turns[::-1])


@router.get(C + "/runs/{turn_id}", response_model=TurnView)
async def run_status(
    project_id: UUID, conversation_id: UUID, turn_id: UUID, session: Db, user: Actor
):
    await conversation_for(session, user, project_id, conversation_id)
    turn = await session.scalar(
        select(Turn).where(Turn.id == turn_id, Turn.conversation_id == conversation_id)
    )
    if not turn:
        raise not_found()
    return (await history(session, [turn]))[0]


async def reserve(session, user, settings, conversation, body, request_id):
    # Serialize the daily reservation across replicas, then release it before network I/O.
    await session.execute(text("SELECT pg_advisory_xact_lock(430062)"))
    existing = await session.scalar(
        select(Turn).where(
            Turn.conversation_id == conversation.id, Turn.client_id == body.client_id
        )
    )
    fingerprint = configuration_checksum(body.model_dump(mode="json"))
    if existing:
        if existing.telemetry.get("fingerprint") != fingerprint:
            raise DomainError(
                409, "MESSAGE_CONFLICT", "Use a new message identifier for a different question."
            )
        return existing, None
    now = await database_now(session)
    today = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    count = await session.scalar(
        select(func.count())
        .select_from(Turn)
        .join(Conversation)
        .where(Conversation.owner_id == user.id, Turn.created_at >= today)
    )
    total = await session.scalar(
        select(func.count()).select_from(Turn).where(Turn.conversation_id == conversation.id)
    )
    if count >= settings.ai_daily_request_limit or total >= 100:
        raise DomainError(
            429, "MESSAGE_LIMIT", "The assistant limit has been reached. Use the manual workspace."
        )
    previous = {}
    recent = (
        await session.scalars(
            select(Turn)
            .where(Turn.conversation_id == conversation.id)
            .order_by(Turn.created_at.desc())
            .limit(settings.ai_max_context_messages)
        )
    ).all()
    for item in reversed(recent):
        previous.update(item.context)
    last = await session.scalar(
        select(Approval)
        .where(
            Approval.conversation_id == conversation.id,
            Approval.status == "consumed",
            Approval.action == "train",
        )
        .order_by(Approval.decided_at.desc())
        .limit(1)
    )
    if last and (
        "experiment_id" not in previous
        or last.decided_at
        > next((t.created_at for t in recent if "experiment_id" in t.context), last.decided_at)
    ):
        previous["experiment_id"] = last.result["experiment_id"]
    calls = 0
    if availability(settings) == "gemini":
        used = await session.scalar(
            select(func.coalesce(func.sum(Turn.provider_calls), 0)).where(Turn.created_at >= today)
        )
        limit = min(settings.ai_max_llm_calls, settings.ai_retry_limit + 1)
        if used + limit <= settings.ai_global_provider_limit:
            calls = limit
    turn = Turn(
        conversation_id=conversation.id,
        client_id=body.client_id,
        request_id=request_id,
        question=redact(body.text)[:1600],
        answer="",
        context={},
        evidence=[],
        telemetry={"status": "running", "fingerprint": fingerprint},
        provider_calls=calls,
    )
    conversation.updated_at = now
    session.add(turn)
    await session.commit()
    return turn, previous


@router.post(C + "/messages", response_model=TurnView)
async def submit(
    project_id: UUID,
    conversation_id: UUID,
    body: MessageInput,
    request: Request,
    session: Db,
    user: Actor,
):
    settings = request.app.state.settings
    slots = request.app.state.agent_slots
    if slots.locked():
        raise DomainError(429, "ASSISTANT_BUSY", "The assistant is busy. Retry shortly.")
    async with slots:
        conversation = await conversation_for(session, user, project_id, conversation_id, lock=True)
        turn, previous = await reserve(
            session, user, settings, conversation, body, request.state.request_id
        )
        if previous is None:
            return (await history(session, [turn]))[0]
        started = perf_counter()
        turn_id = turn.id
        fingerprint = turn.telemetry["fingerprint"]
        events = []
        tools = Tools(session, request, user, project_id, body, previous, events)
        try:
            async with asyncio.timeout(settings.ai_request_timeout_seconds):
                observation, routing = await graph.run(tools, bool(turn.provider_calls))
            turn.answer = observation.answer
            turn.context = observation.context
            turn.evidence = [item.model_dump(mode="json") for item in observation.evidence]
            turn.provider_calls = routing["calls"]
            turn.telemetry = {
                **routing,
                "fingerprint": fingerprint,
                "status": "completed",
                "tools": events,
                "duration_ms": round((perf_counter() - started) * 1000, 2),
                "context_bytes": len(str(previous).encode()),
                "graph_steps": 2,
                "retries": max(0, routing["calls"] - 1),
                "remaining_tools": settings.ai_max_tool_calls - len(events),
                "model": settings.ai_model if routing["calls"] else None,
            }
            if observation.proposal:
                await approvals.issue(
                    session, settings, conversation, turn.id, observation.proposal
                )
            await session.commit()
        except (DomainError, TimeoutError, SQLAlchemyError, asyncio.CancelledError) as error:
            await session.rollback()
            if not isinstance(error, SQLAlchemyError):
                code = error.code if isinstance(error, DomainError) else "run_interrupted"
                await session.execute(
                    update(Turn)
                    .where(Turn.id == turn_id)
                    .values(
                        telemetry={
                            "status": "failed",
                            "error": code,
                            "tools": events,
                            "fingerprint": fingerprint,
                        },
                        answer="The request could not be completed. Check your selection or use the manual workspace.",
                    )
                )
                await session.commit()
            if isinstance(error, DomainError):
                raise
            if isinstance(error, asyncio.CancelledError):
                raise
            raise DomainError(
                503,
                "ASSISTANT_UNAVAILABLE",
                "The run was interrupted. Check conversation history before retrying.",
            ) from None
        return (await history(session, [turn]))[0]


@router.get(C + "/approvals", response_model=list[ApprovalView])
async def pending(
    project_id: UUID,
    conversation_id: UUID,
    session: Db,
    user: Actor,
    offset: int = Query(0, ge=0, le=100),
):
    await conversation_for(session, user, project_id, conversation_id)
    now = await database_now(session)
    records = (
        await session.scalars(
            select(Approval)
            .where(
                Approval.conversation_id == conversation_id,
                Approval.status == "pending",
                Approval.expires_at > now,
            )
            .order_by(Approval.created_at.desc())
            .offset(offset)
            .limit(20)
        )
    ).all()
    return [view(record, now) for record in records]


@router.get(A, response_model=ApprovalView)
async def details(
    project_id: UUID, conversation_id: UUID, approval_id: UUID, session: Db, user: Actor
):
    record = await approval_for(session, user, project_id, conversation_id, approval_id)
    return view(record, await database_now(session))


@router.post(A + "/approve", response_model=ApprovalView)
@router.post(A + "/reject", response_model=ApprovalView)
async def decision(
    project_id: UUID,
    conversation_id: UUID,
    approval_id: UUID,
    body: Decision,
    request: Request,
    session: Db,
    user: Actor,
):
    record = await approval_for(session, user, project_id, conversation_id, approval_id, lock=True)
    return await approvals.decide(
        session, request, user, record, body.digest, request.url.path.endswith("/approve")
    )


@router.patch(A, response_model=ApprovalView)
async def modify(
    project_id: UUID,
    conversation_id: UUID,
    approval_id: UUID,
    body: Modification,
    request: Request,
    session: Db,
    user: Actor,
):
    record = await approval_for(session, user, project_id, conversation_id, approval_id, lock=True)
    await approvals.validate(session, request, user, record, body.digest)
    if record.action != "train":
        raise approvals.stale()
    configuration = body.configuration.model_dump(mode="json")
    original = record.payload["configuration"]
    if any(
        configuration[key] != original[key]
        for key in ("dataset_id", "dataset_version", "task", "target")
    ):
        raise approvals.stale()
    admission = await training.admission(project_id, body.configuration, request, session, user)
    if not admission.decision.startswith("accepted"):
        raise DomainError(
            422, "TRAINING_ADMISSION_DENIED", "Review the configuration and memory budget."
        )
    count = await session.scalar(
        select(func.count()).select_from(Approval).where(Approval.turn_id == record.turn_id)
    )
    if count >= 5:
        raise DomainError(429, "REVISION_LIMIT", "Request a new proposal to make further changes.")
    record.status = "superseded"
    proposal = Proposal(
        action="train",
        payload={**record.payload, "configuration": configuration},
        admission=admission.model_dump(),
    )
    conversation = await conversation_for(session, user, project_id, conversation_id)
    replacement = await approvals.issue(
        session, request.app.state.settings, conversation, record.turn_id, proposal
    )
    await session.commit()
    return replacement
