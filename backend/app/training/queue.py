"""PostgreSQL transitions for the durable, single-slot training queue."""

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.training import CandidateResult, Job, ModelVersion, TrainingAttempt

ACTIVE = ("claimed", "running", "cancel_requested")
WAITING = ("queued", "retry_wait")
NONTERMINAL = (*ACTIVE, *WAITING)


def configuration_checksum(config: dict) -> str:
    data = json.dumps(config, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(data.encode()).hexdigest()


async def queue_lock(session: AsyncSession):
    # Serialize queue capacity checks across API instances and claiming/recovery.
    await session.execute(text("SELECT pg_advisory_xact_lock(430041)"))


async def database_now(session: AsyncSession) -> datetime:
    return await session.scalar(select(func.clock_timestamp()))


def message(job: Job, stage: str):
    job.stage = stage
    job.logs = [*job.logs, stage][-40:]


def terminal(
    job: Job, status: str, now: datetime, code: str | None = None, detail: str | None = None
):
    job.status = status
    job.completed_at = now
    job.lease_expires_at = None
    job.failure_code = code
    job.failure_message = detail
    message(job, detail or status.capitalize())
    if job.started_at:
        job.elapsed_seconds = max(0, int((now - job.started_at).total_seconds()))


@dataclass(frozen=True)
class Claim:
    job_id: UUID
    attempt_id: UUID
    worker_id: str
    guard_id: str
    remaining_seconds: float


class AttemptAborted(Exception):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


async def attempt_for(session: AsyncSession, job: Job) -> TrainingAttempt | None:
    return await session.get(TrainingAttempt, job.attempt_id) if job.attempt_id else None


async def close_attempt(
    session: AsyncSession,
    job: Job,
    now: datetime,
    status: str,
    observations=None,
    trial_failure=None,
):
    attempt = await attempt_for(session, job)
    if attempt:
        attempt.status = status
        attempt.finished_at = now
        attempt.observations = observations or {"stage": job.stage, "result": job.result}
    if job.trial_history:
        state = (
            "cancelled"
            if job.cancellation_requested_at
            else "timed_out"
            if job.deadline_at and job.deadline_at <= now
            else trial_failure or "interrupted"
        )
        job.trial_history = [
            {**item, "status": state, "reason": "Attempt ended before this trial completed."}
            if item["status"] == "running"
            else item
            for item in job.trial_history
        ]


async def fail_or_retry(
    session: AsyncSession,
    job: Job,
    now: datetime,
    settings: Settings,
    code: str,
    detail: str,
    *,
    retryable: bool,
):
    trial_state = (
        "timed_out" if code == "TRAINING_TIMEOUT" else "interrupted" if retryable else "failed"
    )
    await close_attempt(session, job, now, "cleanup_pending", trial_failure=trial_state)
    if job.cancellation_requested_at or job.status == "cancel_requested":
        terminal(
            job, "cancelled", now, "USER_CANCELLED", "Training cancelled; computation stopped."
        )
    elif job.deadline_at and job.deadline_at <= now:
        terminal(
            job, "timed_out", now, "TRAINING_TIMEOUT", "The cumulative training deadline expired."
        )
    elif (
        retryable
        and job.attempt_count < job.max_attempts
        and job.deadline_at
        and job.deadline_at > now + timedelta(seconds=settings.worker_retry_seconds + 8)
    ):
        job.status = "retry_wait"
        job.ready_at = now + timedelta(seconds=settings.worker_retry_seconds)
        job.failure_code, job.failure_message = code, detail
        job.lease_expires_at = None
        job.elapsed_seconds = max(0, int((now - job.started_at).total_seconds()))
        job.result = None
        message(job, f"Retry scheduled: {detail}")
    else:
        terminal(job, "timed_out" if code == "TRAINING_TIMEOUT" else "failed", now, code, detail)


async def claim_next(
    session: AsyncSession, settings: Settings, worker_id: str, guard_id: str
) -> Claim | None:
    """Caller must hold the shared-volume lifetime lock until execution and cleanup stop."""
    await queue_lock(session)
    now = await database_now(session)
    active = await session.scalar(select(Job).where(Job.status.in_(ACTIVE)).with_for_update())
    if active:
        if active.lease_expires_at and active.lease_expires_at > now:
            return None
        # A different kernel or volume cannot prove the previous process has terminated.
        if active.guard_id != guard_id:
            if active.failure_code != "GUARD_UNCONFIRMED":
                active.failure_code = "GUARD_UNCONFIRMED"
                active.failure_message = "Execution slot quarantined until previous host and volume termination can be confirmed."
                message(active, active.failure_message)
            return None
        await fail_or_retry(
            session,
            active,
            now,
            settings,
            "WORKER_INTERRUPTED",
            "Previous worker stopped before completing its attempt.",
            retryable=True,
        )
        await session.flush()
    # An expired retry must become terminal even if no computation is launched.
    expired = (
        await session.scalars(
            select(Job).where(Job.status == "retry_wait", Job.deadline_at <= now).with_for_update()
        )
    ).all()
    for job in expired:
        terminal(
            job, "timed_out", now, "TRAINING_TIMEOUT", "The cumulative training deadline expired."
        )
    job = await session.scalar(
        select(Job)
        .where(Job.status.in_(WAITING), Job.ready_at <= now)
        .order_by(Job.created_at, Job.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if job is None:
        return None
    if job.deadline_at is None:
        job.started_at = now
        job.deadline_at = now + timedelta(seconds=job.effective_config["budget_seconds"])
    if job.deadline_at <= now:
        terminal(
            job, "timed_out", now, "TRAINING_TIMEOUT", "The cumulative training deadline expired."
        )
        return None
    attempt = uuid4()
    job.worker_id, job.attempt_id, job.guard_id = worker_id, attempt, guard_id
    job.status = "claimed"
    job.attempt_count += 1
    job.heartbeat_at = now
    job.lease_expires_at = min(
        job.deadline_at, now + timedelta(seconds=settings.worker_lease_seconds)
    )
    job.failure_code = job.failure_message = None
    message(job, f"Claimed by worker, attempt {job.attempt_count} of {job.max_attempts}")
    session.add(
        TrainingAttempt(
            id=attempt, job_id=job.id, worker_id=worker_id, guard_id=guard_id, status="active"
        )
    )
    return Claim(job.id, attempt, worker_id, guard_id, (job.deadline_at - now).total_seconds())


async def fenced_job(
    session: AsyncSession, claim: Claim, *, allow_cancel=False
) -> tuple[Job, datetime]:
    job = await session.scalar(
        select(Job)
        .where(
            Job.id == claim.job_id,
            Job.attempt_id == claim.attempt_id,
            Job.worker_id == claim.worker_id,
            Job.guard_id == claim.guard_id,
            Job.status.in_(ACTIVE),
        )
        .with_for_update()
    )
    now = await database_now(session)
    if job is None or job.lease_expires_at is None or job.lease_expires_at <= now:
        raise AttemptAborted("LEASE_LOST")
    if not allow_cancel and job.status == "cancel_requested":
        raise AttemptAborted("USER_CANCELLED")
    return job, now


async def heartbeat(session: AsyncSession, claim: Claim, settings: Settings):
    job, now = await fenced_job(session, claim)
    if job.deadline_at <= now:
        raise AttemptAborted("TRAINING_TIMEOUT")
    job.heartbeat_at = now
    job.lease_expires_at = min(
        job.deadline_at, now + timedelta(seconds=settings.worker_lease_seconds)
    )
    job.elapsed_seconds = max(0, int((now - job.started_at).total_seconds()))


async def progress(session: AsyncSession, claim: Claim, stage: str, results: list[dict]):
    job, now = await fenced_job(session, claim)
    job.status = "running"
    job.result = {"candidates": list(results)}
    job.elapsed_seconds = max(0, int((now - job.started_at).total_seconds()))
    message(job, stage)


async def record_trial(session: AsyncSession, claim: Claim, event: dict):
    """Acknowledge trial reservation before fitting; every update is attempt-fenced."""
    job, now = await fenced_job(session, claim)
    history = list(job.trial_history)
    number = event["number"]
    if (
        job.job_type != "training"
        or job.effective_config.get("strategy") != "optimised"
        or event["status"]
        not in {"started", "running", "completed", "failed", "pruned", "timed_out"}
    ):
        raise AttemptAborted("TRAINING_FAILED")
    if event["status"] == "started":
        if number != len(history) + 1 or number > job.effective_config["trial_budget"]:
            raise AttemptAborted("TRAINING_FAILED")
        history.append(
            {
                **event,
                "status": "running",
                "attempt_id": str(claim.attempt_id),
            }
        )
    else:
        if not history or history[-1]["number"] != number or history[-1]["status"] != "running":
            raise AttemptAborted("TRAINING_FAILED")
        if history[-1]["attempt_id"] != str(claim.attempt_id):
            raise AttemptAborted("LEASE_LOST")
        history[-1] = {**history[-1], **event}
    job.trial_history = history
    job.status = "running"
    job.elapsed_seconds = max(0, int((now - job.started_at).total_seconds()))
    message(job, f"Trial {number}: {event['status']}")


async def publish(session: AsyncSession, claim: Claim, result: dict, provenance: dict):
    job, now = await fenced_job(session, claim)
    final = result["final"]
    if not final or not final["reload_verified"]:
        raise ValueError("Invalid model publication.")
    if job.deadline_at <= now:
        raise AttemptAborted("TRAINING_TIMEOUT")
    for candidate in result["candidates"]:
        session.add(
            CandidateResult(job_id=job.id, algorithm=candidate["algorithm"], result=candidate)
        )
    session.add(
        ModelVersion(
            job_id=job.id,
            storage_key=claim.attempt_id,
            metadata_json={
                **final,
                "algorithm": result["winner"],
                "config": job.effective_config,
                "provenance": provenance,
                "split": result["preparation"]["split"],
                "optimisation": result.get("optimisation"),
                "validation": next(
                    r["evaluation"]
                    for r in result["candidates"]
                    if r["algorithm"] == result["winner"]
                ),
            },
        )
    )
    job.result = result
    await close_attempt(session, job, now, "published", result)
    terminal(job, "completed", now, detail=None)


async def publish_explanation(session: AsyncSession, claim: Claim, result: dict):
    job, now = await fenced_job(session, claim)
    if job.job_type != "explanation" or not 0 < result["artifact_bytes"] <= 1_000_000:
        raise ValueError("Invalid explanation publication.")
    if job.deadline_at <= now:
        raise AttemptAborted("TRAINING_TIMEOUT")
    job.result = result
    await close_attempt(session, job, now, "published", result)
    terminal(job, "completed", now)


async def cancel_job(session: AsyncSession, job: Job):
    now = await database_now(session)
    if job.status in WAITING:
        job.cancellation_requested_at = now
        terminal(job, "cancelled", now, "USER_CANCELLED", "Queued training cancelled.")
    elif job.status in ("claimed", "running"):
        job.cancellation_requested_at = now
        job.status = "cancel_requested"
        message(job, "Cancellation requested; waiting for process termination.")
