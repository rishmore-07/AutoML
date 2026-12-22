"""Independent durable training worker. All attempt writes are fenced in PostgreSQL."""

import asyncio
import shutil
import signal
import socket
from pathlib import Path
from time import monotonic
from uuid import uuid4

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.core.logging import configure_logging, logger
from app.database.engine import create_database_engine
from app.database.session import create_session_factory
from app.models.training import CandidateResult, Experiment, Job, ModelVersion, TrainingAttempt
from app.models.workspace import Dataset, DatasetProfile, Project
from app.storage import LocalStorage, file_checksum
from app.training.admission import ARTIFACT_BYTES, assess
from app.training.contracts import ExperimentConfig, ExplanationConfig
from app.training.executor import StageError, execute, supervised
from app.training.queue import (
    ACTIVE,
    WAITING,
    AttemptAborted,
    Claim,
    claim_next,
    configuration_checksum,
    fail_or_retry,
    fenced_job,
    heartbeat,
    progress,
    publish,
    publish_explanation,
    record_trial,
)
from app.training.resource_guard import resource_guard

HEALTH_FILE = Path("/tmp/studio-training-worker-health")


def log_fields(claim: Claim):
    return {
        "job_id": str(claim.job_id),
        "attempt_id": str(claim.attempt_id),
        "worker_id": claim.worker_id,
    }


def healthy():
    HEALTH_FILE.touch()


async def reconcile(factory, storage: LocalStorage, guard_id: str):
    """Only attempt IDs recorded as abandoned can be removed, after checking references."""
    async with factory() as session:
        pending = (
            await session.scalars(
                select(TrainingAttempt.id)
                .where(
                    TrainingAttempt.status == "cleanup_pending",
                    TrainingAttempt.guard_id == guard_id,
                )
                .order_by(TrainingAttempt.updated_at)
                .limit(10)
            )
        ).all()
    for key in pending:
        async with factory.begin() as session:
            attempt = await session.scalar(
                select(TrainingAttempt)
                .where(TrainingAttempt.id == key, TrainingAttempt.status == "cleanup_pending")
                .with_for_update()
            )
            if not attempt:
                continue
            if await session.scalar(select(ModelVersion.id).where(ModelVersion.storage_key == key)):
                attempt.status = "published"
                continue
            try:
                await asyncio.to_thread(storage.delete, key)
            except OSError:
                logger.warning("artifact.cleanup_pending", extra={"attempt_id": str(key)})
                continue
            attempt.status = "cleaned"


async def verify_inputs(factory, claim: Claim, settings: Settings, storage: LocalStorage):
    async with factory.begin() as session:
        job, _ = await fenced_job(session, claim)
        experiment = await session.get(Experiment, job.experiment_id)
        dataset = await session.get(Dataset, experiment.dataset_id)
        project = await session.get(Project, job.project_id)
        profile = await session.scalar(
            select(DatasetProfile).where(DatasetProfile.dataset_id == dataset.id)
        )
        is_explanation = job.job_type == "explanation"
        config = ExperimentConfig.model_validate(
            experiment.config if is_explanation else job.effective_config
        )
        if (
            project.owner_id != job.owner_id
            or project.status != "active"
            or experiment.project_id != project.id
            or dataset.project_id != project.id
            or dataset.id != config.dataset_id
            or dataset.status != "ready"
            or profile is None
            or dataset.version != job.dataset_version
            or dataset.checksum != job.dataset_checksum
            or dataset.processed_checksum != job.parquet_checksum
            or (dataset.target_column, dataset.task) != (config.target, config.task)
            or configuration_checksum(job.effective_config) != job.config_checksum
            or (not is_explanation and experiment.config != job.effective_config)
            or experiment.provenance["dataset_checksum"] != job.dataset_checksum
        ):
            raise AttemptAborted("INVALID_DATASET")
        decision = assess(
            config,
            profile.statistics["columns"],
            dataset.row_count,
            dataset.size_bytes,
            dataset.processed_bytes,
        )
        if (
            not decision.decision.startswith("accepted")
            or decision.estimates["estimated_peak_bytes"] > settings.worker_rss_mb * 1024**2
        ):
            raise AttemptAborted("ADMISSION_REJECTED")
        key, raw_size, raw_checksum, processed_size = (
            dataset.storage_key,
            dataset.size_bytes,
            dataset.checksum,
            dataset.processed_bytes,
        )
        parquet_checksum = job.parquet_checksum
        provenance = dict(experiment.provenance)
        provenance["parquet_checksum"] = parquet_checksum
    try:
        storage.publish(key, raw_size, raw_checksum, processed_size)
    except OSError as exc:
        raise AttemptAborted("DATASET_INTEGRITY") from exc
    path = storage.directory(key) / "data.parquet"
    if not parquet_checksum or file_checksum(path) != parquet_checksum:
        raise AttemptAborted("DATASET_INTEGRITY")
    return config, path, provenance


async def perform_explanation(
    factory, claim, settings, storage, deadline, config, path, provenance
):
    async with factory.begin() as session:
        job, _ = await fenced_job(session, claim)
        explanation = ExplanationConfig.model_validate(job.effective_config)
        model = await session.scalar(
            select(ModelVersion)
            .join(Job)
            .where(
                ModelVersion.id == explanation.model_id,
                Job.experiment_id == job.experiment_id,
                Job.owner_id == job.owner_id,
                Job.job_type == "training",
                Job.status == "completed",
            )
        )
        if (
            model is None
            or ExperimentConfig.model_validate(model.metadata_json["config"]) != config
        ):
            raise AttemptAborted("ARTIFACT_INTEGRITY")
        metadata = model.metadata_json
        if metadata["provenance"]["dataset_checksum"] != job.dataset_checksum:
            raise AttemptAborted("DATASET_INTEGRITY")
        source = storage.directory(model.storage_key)
        await progress(session, claim, "Computing bounded held-out explanations", [])
    directory = storage.create(claim.attempt_id)
    try:
        result = await supervised(
            {
                "stage": "explain",
                "config": config.model_dump(mode="json"),
                "dataset": str(path),
                "directory": str(directory),
                "schema": provenance["feature_schema"],
                "explanation": explanation.model_dump(mode="json"),
                "model_directory": str(source),
                "model_bytes": metadata["artifact_bytes"],
                "model_sha256": metadata["sha256"],
                "split_sha256": metadata["split"]["sha256"],
                "rss_mb": settings.worker_rss_mb,
                "scratch_mb": settings.worker_scratch_mb,
            },
            deadline - monotonic() - 2,
        )
    except StageError as exc:
        async with factory.begin() as session:
            job, now = await fenced_job(session, claim)
            await fail_or_retry(
                session,
                job,
                now,
                settings,
                "TRAINING_TIMEOUT" if exc.status == "timed_out" else "EXPLANATION_FAILED",
                str(exc),
                retryable=False,
            )
        return
    artifact = directory / "explanation.json"
    if (
        artifact.stat().st_size != result["artifact_bytes"]
        or file_checksum(artifact) != result["sha256"]
    ):
        raise AttemptAborted("ARTIFACT_INTEGRITY")
    async with factory.begin() as session:
        await publish_explanation(session, claim, result)


async def perform(
    factory, claim: Claim, settings: Settings, storage: LocalStorage, deadline: float
):
    async def update(stage, candidates):
        async with factory.begin() as session:
            await progress(session, claim, stage, candidates)
        logger.info("training.progress", extra={**log_fields(claim), "stage": stage})

    await update("Verifying dataset integrity and resource admission", [])
    config, path, provenance = await verify_inputs(factory, claim, settings, storage)
    if shutil.disk_usage(storage.root).free < settings.worker_scratch_mb * 1024**2:
        raise AttemptAborted("STORAGE_UNAVAILABLE")
    async with factory.begin() as session:
        job, _ = await fenced_job(session, claim)
        job_type = job.job_type
    if job_type == "explanation":
        await perform_explanation(
            factory, claim, settings, storage, deadline, config, path, provenance
        )
        return
    directory = storage.create(claim.attempt_id)

    async def on_event(event):
        async with factory.begin() as session:
            await record_trial(session, claim, event)

    async with factory.begin() as session:
        job, _ = await fenced_job(session, claim)
        trial_history = list(job.trial_history)
    result = await execute(
        config,
        path,
        directory,
        provenance["feature_schema"],
        update,
        absolute_deadline=deadline,
        rss_mb=settings.worker_rss_mb,
        scratch_mb=settings.worker_scratch_mb,
        on_event=on_event,
        trial_history=trial_history,
    )
    if result["status"] != "completed":
        async with factory.begin() as session:
            job, now = await fenced_job(session, claim)
            job.result = result
            code = result.get("failure_code") or "TRAINING_FAILED"
            await fail_or_retry(
                session,
                job,
                now,
                settings,
                code,
                result["error"] or "Training failed.",
                retryable=code in RETRYABLE,
            )
            if job.status != "retry_wait":
                for candidate in result["candidates"]:
                    session.add(
                        CandidateResult(
                            job_id=job.id, algorithm=candidate["algorithm"], result=candidate
                        )
                    )
        return
    await update("Verifying and publishing fitted pipeline", result["candidates"])
    artifact = directory / "pipeline.joblib"
    final = result["final"]
    if (
        artifact.stat().st_size != final["artifact_bytes"]
        or artifact.stat().st_size > ARTIFACT_BYTES
        or file_checksum(artifact) != final["sha256"]
    ):
        raise AttemptAborted("ARTIFACT_INTEGRITY")
    async with factory.begin() as session:
        await publish(session, claim, result, provenance)
    logger.info(
        "training.completed",
        extra={
            **log_fields(claim),
            "duration_ms": round(result["duration_seconds"] * 1000),
            "peak_rss_kib": final["peak_rss_kib"],
            "artifact_bytes": final["artifact_bytes"],
        },
    )


async def monitor(factory, claim: Claim, settings: Settings, stop: asyncio.Event):
    while True:
        try:
            await asyncio.wait_for(stop.wait(), timeout=settings.worker_heartbeat_seconds)
            raise AttemptAborted("WORKER_SHUTDOWN")
        except TimeoutError:
            pass
        try:
            async with asyncio.timeout(settings.worker_heartbeat_seconds):
                async with factory.begin() as session:
                    await heartbeat(session, claim, settings)
            healthy()
        except (SQLAlchemyError, TimeoutError) as exc:
            raise AttemptAborted("DATABASE_UNAVAILABLE") from exc


FAILURES = {
    "USER_CANCELLED": "Training cancelled.",
    "WORKER_SHUTDOWN": "Worker stopped gracefully.",
    "LEASE_LOST": "Execution lease was lost.",
    "DATABASE_UNAVAILABLE": "Database temporarily unavailable.",
    "TRAINING_TIMEOUT": "The cumulative training deadline expired.",
    "INVALID_DATASET": "Dataset or approved configuration is no longer valid.",
    "ADMISSION_REJECTED": "Worker resource admission rejected the configuration.",
    "DATASET_INTEGRITY": "Dataset checksum or size verification failed.",
    "ARTIFACT_INTEGRITY": "Model checksum or size verification failed.",
    "STORAGE_UNAVAILABLE": "Private storage temporarily unavailable.",
    "TRAINING_FAILED": "Training stopped unexpectedly.",
}
RETRYABLE = {"WORKER_SHUTDOWN", "DATABASE_UNAVAILABLE", "STORAGE_UNAVAILABLE"}


async def run_claim(
    factory, claim: Claim, settings: Settings, storage: LocalStorage, stop: asyncio.Event
):
    deadline = monotonic() + claim.remaining_seconds
    work = asyncio.create_task(perform(factory, claim, settings, storage, deadline))
    watcher = asyncio.create_task(monitor(factory, claim, settings, stop))
    code = None
    try:
        async with asyncio.timeout_at(deadline):
            done, _ = await asyncio.wait({work, watcher}, return_when=asyncio.FIRST_COMPLETED)
            # A successful committed publication is authoritative if both tasks finish together.
            if work in done:
                await work
            else:
                await watcher
    except AttemptAborted as exc:
        code = exc.code
    except TimeoutError:
        code = "TRAINING_TIMEOUT"
    except SQLAlchemyError:
        code = "DATABASE_UNAVAILABLE"
    except OSError:
        code = "STORAGE_UNAVAILABLE"
    except asyncio.CancelledError:
        code = "WORKER_SHUTDOWN"
        raise
    except Exception:
        code = "TRAINING_FAILED"
    finally:
        for task in (work, watcher):
            if not task.done():
                task.cancel()
        # The supervisor reaps its child's process group before this returns.
        await asyncio.gather(work, watcher, return_exceptions=True)
        if code:
            logger.info("training.stopped", extra={**log_fields(claim), "failure_code": code})
            try:
                async with factory.begin() as session:
                    job, now = await fenced_job(session, claim, allow_cancel=True)
                    await fail_or_retry(
                        session,
                        job,
                        now,
                        settings,
                        code,
                        FAILURES[code],
                        retryable=code in RETRYABLE,
                    )
            except (AttemptAborted, SQLAlchemyError):
                # Expired lease or uncertain commit: reconcile only with the lifetime guard.
                pass


async def run_once(factory, settings: Settings, worker_id: str, stop: asyncio.Event) -> bool:
    if stop.is_set():
        return False
    # Idle polling must not contend with dataset preview/intake for the expensive-work guard.
    async with factory() as session:
        now = func.clock_timestamp()
        eligible = await session.scalar(
            select(Job.id)
            .where(
                or_(
                    and_(Job.status.in_(WAITING), Job.ready_at <= now),
                    and_(Job.status.in_(ACTIVE), Job.lease_expires_at <= now),
                    and_(Job.status == "retry_wait", Job.deadline_at <= now),
                )
            )
            .limit(1)
        )
        pending = await session.scalar(
            select(TrainingAttempt.id).where(TrainingAttempt.status == "cleanup_pending").limit(1)
        )
    if not eligible and not pending:
        healthy()
        return False
    storage = LocalStorage(settings.storage_directory)
    with resource_guard(settings.storage_directory) as guard_id:
        if guard_id is None:
            healthy()
            return False
        async with factory.begin() as session:
            claim = await claim_next(session, settings, worker_id, guard_id)
        healthy()
        if claim is not None:
            logger.info("training.claimed", extra=log_fields(claim))
            await run_claim(factory, claim, settings, storage, stop)
        await reconcile(factory, storage, guard_id)
        return claim is not None


async def serve(settings: Settings):
    worker_id = settings.worker_id or f"{socket.gethostname()}-{uuid4().hex[:12]}"
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop.set)
    settings = settings.model_copy(update={"database_pool_size": 2, "database_max_overflow": 0})
    engine = create_database_engine(settings)
    factory = create_session_factory(engine)
    delay = settings.worker_poll_seconds
    try:
        while not stop.is_set():
            try:
                worked = await run_once(factory, settings, worker_id, stop)
                delay = settings.worker_poll_seconds if worked else min(5, delay * 1.5)
            except (SQLAlchemyError, OSError):
                logger.warning("worker.temporarily_unavailable", extra={"worker_id": worker_id})
                delay = min(5, delay * 2)
            try:
                await asyncio.wait_for(stop.wait(), delay)
            except TimeoutError:
                pass
    finally:
        await engine.dispose()


def main():
    settings = Settings()
    configure_logging(settings.log_level or "INFO")
    asyncio.run(serve(settings))


if __name__ == "__main__":
    main()
