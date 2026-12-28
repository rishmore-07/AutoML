import asyncio
from uuid import UUID

from fastapi import APIRouter, Header, Request
from sqlalchemy import func, select

from app.api.v1.endpoints.workspace import (
    Actor,
    Db,
    dataset_for,
    lock_user,
    not_found,
    profile_for,
    project_for,
    storage,
)
from app.core.exceptions import DomainError
from app.core.logging import logger
from app.models.training import Experiment, Job, ModelVersion, TrainingAttempt
from app.models.workspace import Project
from app.storage import file_checksum
from app.training.admission import assess
from app.training.contracts import ExperimentConfig, ExplanationConfig
from app.training.queue import (
    ACTIVE,
    NONTERMINAL,
    cancel_job,
    configuration_checksum,
    database_now,
    queue_lock,
)

router = APIRouter(tags=["training"])
P = "/projects/{project_id}/experiments"
E = P + "/{experiment_id}"


async def validate_dataset(
    session: Db, user: Actor, project_id: UUID, config: ExperimentConfig, lock=False
):
    dataset = await dataset_for(session, user, project_id, config.dataset_id, lock=lock)
    profile = await profile_for(session, dataset.id)
    if dataset.status != "ready" or profile is None or dataset.version != config.dataset_version:
        raise DomainError(
            422, "DATASET_NOT_READY", "Select a profiled, current immutable dataset version."
        )
    if (dataset.target_column, dataset.task) != (config.target, config.task):
        raise DomainError(
            422, "TARGET_NOT_CONFIRMED", "Confirm the target and task on the dataset first."
        )
    admission = assess(
        config,
        profile.statistics["columns"],
        dataset.row_count,
        dataset.size_bytes,
        dataset.processed_bytes,
    )
    return dataset, admission


async def experiment_for(
    session: Db, user: Actor, project_id: UUID, experiment_id: UUID, lock=False
):
    await project_for(session, user, project_id, lock=lock)
    query = select(Experiment).where(
        Experiment.id == experiment_id, Experiment.project_id == project_id
    )
    if lock:
        query = query.with_for_update()
    experiment = await session.scalar(query)
    if experiment is None:
        raise not_found()
    return experiment


def experiment_json(experiment, job=None, model=None):
    return {
        "id": experiment.id,
        "project_id": experiment.project_id,
        "created_at": experiment.created_at,
        "config": experiment.config,
        "admission": experiment.admission,
        "provenance": experiment.provenance,
        "job": None
        if job is None
        else {
            "id": job.id,
            "job_type": job.job_type,
            "trial_history": job.trial_history,
            "status": job.status,
            "stage": job.stage,
            "logs": job.logs,
            "created_at": job.created_at,
            "updated_at": job.updated_at,
            "result": job.result,
            "attempt_count": job.attempt_count,
            "max_attempts": job.max_attempts,
            "ready_at": job.ready_at,
            "started_at": job.started_at,
            "completed_at": job.completed_at,
            "heartbeat_at": job.heartbeat_at,
            "deadline_at": job.deadline_at,
            "elapsed_seconds": job.elapsed_seconds,
            "failure_code": job.failure_code,
            "failure_message": job.failure_message,
            "cancellation_requested_at": job.cancellation_requested_at,
        },
        "model": None
        if model is None
        else {"id": model.id, "version": model.version, **model.metadata_json},
    }


async def details(session, experiment):
    job = await session.scalar(
        select(Job).where(Job.experiment_id == experiment.id, Job.job_type == "training")
    )
    model = (
        await session.scalar(select(ModelVersion).where(ModelVersion.job_id == job.id))
        if job
        else None
    )
    return experiment_json(experiment, job, model)


@router.post(P + "/admission")
async def admission(
    project_id: UUID, body: ExperimentConfig, request: Request, session: Db, user: Actor
):
    _, decision = await validate_dataset(session, user, project_id, body)
    active = await session.scalar(select(Job.id).where(Job.status.in_(ACTIVE)).limit(1))
    if active is not None:
        decision.warnings.append(
            "Training is active; admitted experiments wait in the durable queue."
        )
        if decision.decision == "accepted":
            decision.decision = "accepted_with_warnings"
    settings = request.app.state.settings
    decision.estimates["worker_memory_limit_bytes"] = settings.worker_rss_mb * 1024**2
    if (
        decision.decision.startswith("accepted")
        and decision.estimates["estimated_peak_bytes"] > settings.worker_rss_mb * 1024**2
    ):
        decision.decision = "modification_recommended"
        decision.reasons.append(
            "The configured worker memory limit requires a smaller configuration."
        )
    count = await session.scalar(
        select(func.count()).select_from(Job).where(Job.status.in_(NONTERMINAL))
    )
    if count >= settings.queue_capacity:
        decision.warnings.append(
            "The durable queue is currently full; submission may need to be retried."
        )
        if decision.decision == "accepted":
            decision.decision = "accepted_with_warnings"
    return decision


@router.post(P, status_code=201)
async def create_experiment(project_id: UUID, body: ExperimentConfig, session: Db, user: Actor):
    experiment = await create_draft(project_id, body, session, user)
    await session.commit()
    return experiment_json(experiment)


async def create_draft(project_id, body, session, user):
    await lock_user(session, user)
    dataset, decision = await validate_dataset(session, user, project_id, body, lock=True)
    if decision.decision not in {"accepted", "accepted_with_warnings"}:
        raise DomainError(
            422,
            "TRAINING_ADMISSION_DENIED",
            "Revise the configuration using the admission recommendations.",
        )
    count = await session.scalar(
        select(func.count())
        .select_from(Experiment)
        .join(Project)
        .where(Project.owner_id == user.id)
    )
    if count >= 20:
        raise DomainError(
            429,
            "EXPERIMENT_QUOTA",
            "Delete unused experiments before creating another (maximum 20).",
        )
    experiment = Experiment(
        project_id=project_id,
        dataset_id=dataset.id,
        config=body.model_dump(mode="json"),
        admission=decision.model_dump(),
        provenance={
            "dataset_checksum": dataset.checksum,
            "dataset_version": dataset.version,
            "feature_schema": {
                c["name"]: c["type"] for c in dataset.columns if c["name"] in body.features
            },
            "target_schema": next(c for c in dataset.columns if c["name"] == body.target),
        },
    )
    session.add(experiment)
    await session.flush()
    await session.refresh(experiment)
    return experiment


@router.get(P)
async def list_experiments(project_id: UUID, request: Request, session: Db, user: Actor):
    await project_for(session, user, project_id)
    items = (
        await session.scalars(
            select(Experiment)
            .where(Experiment.project_id == project_id)
            .order_by(Experiment.created_at.desc())
        )
    ).all()
    return {"items": [await details(session, item) for item in items]}


@router.get(E)
async def read_experiment(
    project_id: UUID, experiment_id: UUID, request: Request, session: Db, user: Actor
):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    return await details(session, experiment)


@router.get("/projects/{project_id}/jobs/{job_id}")
async def read_job(project_id: UUID, job_id: UUID, request: Request, session: Db, user: Actor):
    await project_for(session, user, project_id)
    job = await session.scalar(
        select(Job).join(Experiment).where(Job.id == job_id, Experiment.project_id == project_id)
    )
    if job is None:
        raise not_found()
    experiment = await experiment_for(session, user, project_id, job.experiment_id)
    return experiment_json(experiment, job)["job"]


@router.get(E + "/models")
async def read_models(project_id: UUID, experiment_id: UUID, session: Db, user: Actor):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    model = (await details(session, experiment))["model"]
    return {"items": [model] if model else []}


@router.get(E + "/trials")
async def read_trials(project_id: UUID, experiment_id: UUID, session: Db, user: Actor):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    job = await session.scalar(
        select(Job).where(
            Job.experiment_id == experiment.id,
            Job.job_type == "training",
        )
    )
    history = list(job.trial_history) if job else []
    return {
        "items": history,
        "trial_budget": experiment.config.get("trial_budget", 5)
        if experiment.config.get("strategy") == "optimised"
        else 0,
    }


@router.get(E + "/trials/{number}")
async def read_trial(project_id: UUID, experiment_id: UUID, number: int, session: Db, user: Actor):
    history = await read_trials(project_id, experiment_id, session, user)
    for item in history["items"]:
        if item["number"] == number:
            return item
    raise not_found()


@router.post(E + "/start", status_code=202)
async def start_experiment(
    project_id: UUID,
    experiment_id: UUID,
    request: Request,
    session: Db,
    user: Actor,
    idempotency_key: str | None = Header(
        default=None, alias="Idempotency-Key", min_length=1, max_length=128
    ),
):
    result = await enqueue_training(
        project_id, experiment_id, request, session, user, idempotency_key
    )
    await session.commit()
    return result


async def enqueue_training(project_id, experiment_id, request, session, user, idempotency_key=None):
    await queue_lock(session)
    experiment = await experiment_for(session, user, project_id, experiment_id, lock=True)
    key = idempotency_key or str(experiment_id)
    checksum = configuration_checksum(experiment.config)
    previous = await session.scalar(
        select(Job).where(Job.owner_id == user.id, Job.idempotency_key == key)
    )
    if previous and (
        previous.experiment_id != experiment_id or previous.config_checksum != checksum
    ):
        raise DomainError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "The idempotency key belongs to a different experiment configuration.",
        )
    existing = await session.scalar(
        select(Job).where(Job.experiment_id == experiment_id, Job.job_type == "training")
    )
    if existing is not None:
        if idempotency_key is not None:
            if existing.idempotency_key not in (None, key):
                raise DomainError(
                    409,
                    "IDEMPOTENCY_CONFLICT",
                    "This experiment already has a different execution idempotency key.",
                )
            if existing.idempotency_key is None:
                # A migrated Phase 3 record did not have an idempotency key.
                existing.idempotency_key = key
                await session.flush()
        return await details(session, experiment)
    settings = request.app.state.settings
    config = ExperimentConfig.model_validate(experiment.config)
    dataset, decision = await validate_dataset(session, user, project_id, config, lock=True)
    if (
        not decision.decision.startswith("accepted")
        or decision.estimates["estimated_peak_bytes"] > settings.worker_rss_mb * 1024**2
    ):
        raise DomainError(
            422, "TRAINING_ADMISSION_DENIED", "The configuration is no longer admissible."
        )
    global_count = await session.scalar(
        select(func.count()).select_from(Job).where(Job.status.in_(NONTERMINAL))
    )
    owner_count = await session.scalar(
        select(func.count())
        .select_from(Job)
        .where(Job.status.in_(NONTERMINAL), Job.owner_id == user.id)
    )
    if global_count >= settings.queue_capacity or owner_count >= settings.user_queue_limit:
        raise DomainError(
            429, "QUEUE_FULL", "The queue capacity is reached. Retry when an execution finishes."
        )
    if dataset.processed_checksum is None:
        # Legacy Phase 3 datasets gain a Parquet checksum once before their first durable submission.
        try:
            local = storage(request)
            await asyncio.to_thread(
                local.publish,
                dataset.storage_key,
                dataset.size_bytes,
                dataset.checksum,
                dataset.processed_bytes,
            )
            dataset.processed_checksum = await asyncio.to_thread(
                file_checksum, local.directory(dataset.storage_key) / "data.parquet"
            )
        except OSError as exc:
            raise DomainError(
                422,
                "DATASET_INTEGRITY",
                "The existing dataset artifact failed integrity verification.",
            ) from exc
    now = await database_now(session)
    job = Job(
        experiment_id=experiment.id,
        project_id=project_id,
        owner_id=user.id,
        status="queued",
        stage="Waiting for a training worker",
        logs=["Training job queued"],
        ready_at=now,
        effective_config=experiment.config,
        config_checksum=checksum,
        dataset_version=dataset.version,
        dataset_checksum=dataset.checksum,
        parquet_checksum=dataset.processed_checksum,
        idempotency_key=key,
        max_attempts=settings.worker_max_attempts,
    )
    session.add(job)
    await session.flush()
    await session.refresh(job)
    logger.info(
        "training.staged",
        extra={
            "request_id": request.state.request_id,
            "job_id": str(job.id),
            "experiment_id": str(experiment.id),
        },
    )
    return experiment_json(experiment, job)


@router.post("/projects/{project_id}/jobs/{job_id}/cancel")
async def cancel(project_id: UUID, job_id: UUID, session: Db, user: Actor):
    await project_for(session, user, project_id)
    job = await session.scalar(
        select(Job)
        .where(Job.id == job_id, Job.project_id == project_id, Job.owner_id == user.id)
        .with_for_update()
    )
    if job is None:
        raise not_found()
    await cancel_job(session, job)
    await session.commit()
    experiment = await experiment_for(session, user, project_id, job.experiment_id)
    if job.job_type == "explanation":
        await session.refresh(job)
        return experiment_json(experiment, job)["job"]
    return await details(session, experiment)


@router.get(E + "/explanations")
async def list_explanations(project_id: UUID, experiment_id: UUID, session: Db, user: Actor):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    jobs = (
        await session.scalars(
            select(Job)
            .where(
                Job.experiment_id == experiment.id,
                Job.job_type == "explanation",
            )
            .order_by(Job.created_at.desc())
        )
    ).all()
    return {
        "items": [
            {**experiment_json(experiment, job)["job"], "config": job.effective_config}
            for job in jobs
        ]
    }


@router.post(E + "/explanations", status_code=202)
async def request_explanation(
    project_id: UUID,
    experiment_id: UUID,
    body: ExplanationConfig,
    request: Request,
    session: Db,
    user: Actor,
):
    result = await enqueue_explanation(project_id, experiment_id, body, request, session, user)
    await session.commit()
    return result


async def enqueue_explanation(project_id, experiment_id, body, request, session, user):
    await queue_lock(session)
    experiment = await experiment_for(session, user, project_id, experiment_id, lock=True)
    model = await session.scalar(
        select(ModelVersion)
        .join(Job)
        .where(
            ModelVersion.id == body.model_id,
            Job.experiment_id == experiment.id,
            Job.owner_id == user.id,
            Job.status == "completed",
            Job.job_type == "training",
        )
    )
    if model is None:
        raise not_found()
    if body.method == "shap" and model.metadata_json["algorithm"].startswith("sgd"):
        raise DomainError(
            422,
            "EXPLANATION_UNSUPPORTED",
            "SHAP is unavailable for SGD models. Select permutation importance.",
        )
    labels = model.metadata_json.get("evaluation", {}).get("charts", {}).get("labels", [])
    if body.method == "shap" and len(labels) > 2:
        raise DomainError(
            422,
            "EXPLANATION_UNSUPPORTED",
            "SHAP currently supports binary classification and regression. Select permutation importance.",
        )
    if len(labels) > body.sample_size:
        raise DomainError(
            422, "EXPLANATION_SAMPLE", "Increase the sample size to cover the model classes."
        )
    schema = experiment.provenance["feature_schema"]
    training = ExperimentConfig.model_validate(experiment.config)
    width = sum(
        1 if schema[name] == "numerical" else training.max_categories for name in training.features
    )
    if body.method == "shap" and width * (body.sample_size + body.background_size) > 100_000:
        raise DomainError(
            422,
            "EXPLANATION_ADMISSION",
            "Reduce the sample or background size for the transformed feature bound.",
        )
    configuration = body.model_dump(mode="json")
    checksum = configuration_checksum(configuration)
    previous = (
        await session.scalars(
            select(Job)
            .where(
                Job.experiment_id == experiment.id,
                Job.job_type == "explanation",
            )
            .order_by(Job.created_at.desc())
        )
    ).all()
    for job in previous:
        if job.config_checksum == checksum and job.status in (*NONTERMINAL, "completed"):
            return {**experiment_json(experiment, job)["job"], "config": job.effective_config}
    if len(previous) >= 5:
        raise DomainError(
            429,
            "EXPLANATION_QUOTA",
            "At most five explanation requests per experiment are supported.",
        )
    settings = request.app.state.settings
    global_count = await session.scalar(
        select(func.count()).select_from(Job).where(Job.status.in_(NONTERMINAL))
    )
    owner_count = await session.scalar(
        select(func.count())
        .select_from(Job)
        .where(Job.status.in_(NONTERMINAL), Job.owner_id == user.id)
    )
    if global_count >= settings.queue_capacity or owner_count >= settings.user_queue_limit:
        raise DomainError(429, "QUEUE_FULL", "The queue capacity is reached.")
    source = await session.get(Job, model.job_id)
    job = Job(
        experiment_id=experiment.id,
        project_id=project_id,
        owner_id=user.id,
        status="queued",
        job_type="explanation",
        ready_at=await database_now(session),
        stage="Waiting for an explanation worker",
        logs=["Explanation queued"],
        effective_config=configuration,
        config_checksum=checksum,
        dataset_version=source.dataset_version,
        dataset_checksum=source.dataset_checksum,
        parquet_checksum=source.parquet_checksum,
        max_attempts=settings.worker_max_attempts,
    )
    session.add(job)
    await session.flush()
    await session.refresh(job)
    return {**experiment_json(experiment, job)["job"], "config": job.effective_config}


@router.get(E + "/explanations/{job_id}/result")
async def read_explanation(
    project_id: UUID,
    experiment_id: UUID,
    job_id: UUID,
    request: Request,
    session: Db,
    user: Actor,
):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    job = await session.scalar(
        select(Job).where(
            Job.id == job_id,
            Job.experiment_id == experiment.id,
            Job.job_type == "explanation",
            Job.owner_id == user.id,
            Job.status == "completed",
        )
    )
    if job is None or job.result is None:
        raise not_found()
    import json

    try:
        artifact = storage(request).directory(job.attempt_id) / "explanation.json"
        if (
            artifact.stat().st_size != job.result["artifact_bytes"]
            or artifact.stat().st_size > 1_000_000
        ):
            raise OSError("Invalid explanation size")
        if await asyncio.to_thread(file_checksum, artifact) != job.result["sha256"]:
            raise OSError("Invalid explanation checksum")
        return json.loads(artifact.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise DomainError(
            503, "EXPLANATION_INTEGRITY", "The explanation artifact failed verification."
        ) from exc


@router.get("/projects/{project_id}/jobs")
async def list_jobs(project_id: UUID, session: Db, user: Actor):
    await project_for(session, user, project_id)
    jobs = (
        await session.scalars(
            select(Job)
            .where(Job.project_id == project_id, Job.owner_id == user.id)
            .order_by(Job.created_at.desc())
            .limit(50)
        )
    ).all()
    items = []
    for job in jobs:
        experiment = await session.get(Experiment, job.experiment_id)
        items.append(experiment_json(experiment, job)["job"] | {"experiment_id": experiment.id})
    return {"items": items}


@router.delete(E)
async def delete_experiment(
    project_id: UUID, experiment_id: UUID, request: Request, session: Db, user: Actor
):
    await experiment_for(session, user, project_id, experiment_id)
    experiment = await experiment_for(session, user, project_id, experiment_id, lock=True)
    jobs = (
        await session.scalars(
            select(Job).where(Job.experiment_id == experiment.id).with_for_update()
        )
    ).all()
    if any(job.status in NONTERMINAL for job in jobs):
        raise DomainError(409, "TRAINING_BUSY", "Wait for the execution to finish.")
    for job in jobs:
        if job.status in NONTERMINAL:
            raise DomainError(409, "TRAINING_BUSY", "Wait for the execution to finish.")
        try:
            keys = {job.id}
            keys.update(
                (
                    await session.scalars(
                        select(TrainingAttempt.id).where(TrainingAttempt.job_id == job.id)
                    )
                ).all()
            )
            model = await session.scalar(select(ModelVersion).where(ModelVersion.job_id == job.id))
            if model:
                keys.add(model.storage_key)
            for key in keys:
                await asyncio.to_thread(storage(request).delete, key)
        except OSError as exc:
            raise DomainError(
                503, "CLEANUP_PENDING", "Private artifact cleanup is pending; retry deletion."
            ) from exc
    await session.delete(experiment)
    await session.commit()
    return {"deleted": True}
