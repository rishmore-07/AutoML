"""Bind the approval to immutable application data and commit it with its job."""

from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import select

from app.agent.graph import checkpoint
from app.agent.provider import availability
from app.api.v1.endpoints import training
from app.core.exceptions import DomainError
from app.models.agent import Approval
from app.models.training import Job
from app.training.contracts import ExperimentConfig, ExplanationConfig
from app.training.queue import (
    NONTERMINAL,
    cancel_job,
    configuration_checksum,
    database_now,
    queue_lock,
)


def digest(record):
    return configuration_checksum(
        {
            "id": str(record.id),
            "owner": str(record.owner_id),
            "project": str(record.project_id),
            "conversation": str(record.conversation_id),
            "turn": str(record.turn_id),
            "expires": record.expires_at.isoformat(),
            "action": record.action,
            "payload": record.payload,
            "admission": record.admission,
        }
    )


async def issue(session, settings, conversation, turn_id, proposal):
    now = await database_now(session)
    record = Approval(
        id=uuid4(),
        conversation_id=conversation.id,
        turn_id=turn_id,
        project_id=conversation.project_id,
        owner_id=conversation.owner_id,
        action=proposal.action,
        payload=proposal.payload,
        admission=proposal.admission,
        expires_at=now + timedelta(seconds=settings.ai_approval_ttl_seconds),
    )
    record.digest = digest(record)
    record.checkpoint = checkpoint(record.id, record.action, record.digest)
    session.add(record)
    await session.flush()
    return record


def stale():
    return DomainError(
        409, "APPROVAL_STALE", "The proposal has changed or expired. Request a new proposal."
    )


async def validate(session, request, user, record, supplied_digest):
    if supplied_digest != record.digest:
        raise stale()
    if record.status != "pending":
        raise stale()
    now = await database_now(session)
    if record.expires_at <= now:
        record.status = "expired"
        await session.commit()
        raise stale()
    if digest(record) != record.digest:
        raise stale()
    if availability(request.app.state.settings) == "disabled":
        raise DomainError(409, "AI_DISABLED", "Use the manual experiment workflow.")
    record.decided_at = now
    record.decided_by = user.id


async def execute(record, session, request, user):
    payload = record.payload
    project = record.project_id
    await queue_lock(session)
    if record.expires_at <= await database_now(session):
        raise stale()
    if record.action == "train":
        config = ExperimentConfig.model_validate(payload["configuration"])
        dataset, _ = await training.validate_dataset(session, user, project, config, lock=True)
        if dataset.checksum != payload["dataset_checksum"]:
            raise stale()
        experiment = await training.create_draft(project, config, session, user)
        result = await training.enqueue_training(
            project, experiment.id, request, session, user, str(record.id)
        )
        job = result["job"]
    else:
        experiment = await training.experiment_for(
            session, user, project, UUID(payload["experiment_id"]), lock=True
        )
        if record.action == "cancel":
            target = await session.scalar(
                select(Job)
                .where(
                    Job.id == UUID(payload["job_id"]),
                    Job.experiment_id == experiment.id,
                    Job.project_id == project,
                    Job.owner_id == user.id,
                    Job.job_type == "training",
                )
                .with_for_update()
            )
            if (
                not target
                or target.status not in NONTERMINAL
                or target.status == "cancel_requested"
            ):
                raise stale()
            await cancel_job(session, target)
            job = {"id": target.id, "status": target.status}
        elif record.action == "explain":
            config = ExplanationConfig.model_validate(payload["configuration"])
            model = (await training.details(session, experiment))["model"]
            if (
                not model
                or model["sha256"] != payload["model_sha256"]
                or model["id"] != config.model_id
            ):
                raise stale()
            job = await training.enqueue_explanation(
                project, experiment.id, config, request, session, user
            )
        else:
            raise stale()
    return {"experiment_id": str(experiment.id), "job_id": str(job["id"]), "status": job["status"]}


async def decide(session, request, user, record, supplied_digest, approve):
    if record.status == "consumed" and approve and record.digest == supplied_digest:
        return record
    if record.status == "rejected" and not approve and record.digest == supplied_digest:
        return record
    await validate(session, request, user, record, supplied_digest)
    if not checkpoint(record.id, record.action, record.digest, record.checkpoint, approve):
        raise stale()
    if approve:
        try:
            async with session.begin_nested():
                record.result = await execute(record, session, request, user)
        except DomainError as error:
            record.status = "failed"
            record.result = {"error": error.code}
            await session.commit()
            raise
        record.status = "consumed"
    else:
        record.status = "rejected"
    await session.commit()
    return record
