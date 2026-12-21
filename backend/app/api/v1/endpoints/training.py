import asyncio
import hashlib
from datetime import UTC, datetime, timedelta
from time import monotonic
from uuid import UUID

from fastapi import APIRouter, Request
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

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
from app.dataset_service import processing_slot
from app.models.training import CandidateResult, Experiment, Job, ModelVersion
from app.models.workspace import Project
from app.training.admission import ARTIFACT_BYTES, assess
from app.training.contracts import ExperimentConfig
from app.training.executor import execute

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


async def refresh_interrupted(session: Db, request: Request):
    expired = (
        await session.scalars(
            select(Job)
            .where(
                Job.status == "running",
                Job.deadline_at < datetime.now(UTC),
            )
            .with_for_update()
        )
    ).all()
    for job in expired:
        try:
            await asyncio.to_thread(storage(request).delete, job.id)
        except OSError:
            pass
        job.status = "interrupted"
        job.stage = "Execution deadline expired; create a new experiment to retry."
        job.logs = [*job.logs, job.stage]
    await session.commit()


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
            "status": job.status,
            "stage": job.stage,
            "logs": job.logs,
            "created_at": job.created_at,
            "updated_at": job.updated_at,
            "result": job.result,
        },
        "model": None
        if model is None
        else {"id": model.id, "version": model.version, **model.metadata_json},
    }


async def details(session, experiment):
    job = await session.scalar(select(Job).where(Job.experiment_id == experiment.id))
    model = (
        await session.scalar(select(ModelVersion).where(ModelVersion.job_id == job.id))
        if job
        else None
    )
    return experiment_json(experiment, job, model)


@router.post(P + "/admission")
async def admission(project_id: UUID, body: ExperimentConfig, session: Db, user: Actor):
    _, decision = await validate_dataset(session, user, project_id, body)
    active = await session.scalar(
        select(Job.id).where(Job.status == "running", Job.deadline_at > datetime.now(UTC)).limit(1)
    )
    if active is not None:
        decision.warnings.append(
            "The local training slot is occupied. Start after the current execution completes."
        )
        if decision.decision == "accepted":
            decision.decision = "accepted_with_warnings"
    return decision


@router.post(P, status_code=201)
async def create_experiment(project_id: UUID, body: ExperimentConfig, session: Db, user: Actor):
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
    await session.commit()
    await session.refresh(experiment)
    return experiment_json(experiment)


@router.get(P)
async def list_experiments(project_id: UUID, request: Request, session: Db, user: Actor):
    await project_for(session, user, project_id)
    await refresh_interrupted(session, request)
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
    await refresh_interrupted(session, request)
    return await details(session, experiment)


@router.get("/projects/{project_id}/jobs/{job_id}")
async def read_job(project_id: UUID, job_id: UUID, request: Request, session: Db, user: Actor):
    await project_for(session, user, project_id)
    await refresh_interrupted(session, request)
    job = await session.scalar(
        select(Job).join(Experiment).where(Job.id == job_id, Experiment.project_id == project_id)
    )
    if job is None:
        raise not_found()
    experiment = await experiment_for(session, user, project_id, job.experiment_id)
    return (await details(session, experiment))["job"]


@router.get(E + "/models")
async def read_models(project_id: UUID, experiment_id: UUID, session: Db, user: Actor):
    experiment = await experiment_for(session, user, project_id, experiment_id)
    model = (await details(session, experiment))["model"]
    return {"items": [model] if model else []}


@router.post(E + "/start")
async def start_experiment(
    project_id: UUID, experiment_id: UUID, request: Request, session: Db, user: Actor
):
    await experiment_for(session, user, project_id, experiment_id)
    await refresh_interrupted(session, request)
    async with processing_slot(request):
        experiment = await experiment_for(session, user, project_id, experiment_id, lock=True)
        existing = await session.scalar(select(Job).where(Job.experiment_id == experiment.id))
        if existing is not None:
            return await details(session, experiment)
        config = ExperimentConfig.model_validate(experiment.config)
        dataset, decision = await validate_dataset(session, user, project_id, config, lock=True)
        if decision.decision not in {"accepted", "accepted_with_warnings"}:
            raise DomainError(
                422, "TRAINING_ADMISSION_DENIED", "The configuration is no longer admissible."
            )
        job = Job(
            experiment_id=experiment.id,
            status="running",
            stage="Starting local execution",
            logs=["Starting local execution"],
            deadline_at=datetime.now(UTC) + timedelta(seconds=config.budget_seconds + 10),
        )
        session.add(job)
        try:
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            raise DomainError(
                409,
                "TRAINING_BUSY",
                "Another local training is executing or this experiment has started.",
            ) from exc
        artifact_storage = storage(request)
        job_id = job.id

        async def update(stage, results):
            job.stage = stage
            job.logs = [*job.logs, stage]
            job.result = {"candidates": list(results)}
            await session.commit()

        execution_started = monotonic()
        deadline = execution_started + config.budget_seconds

        async def perform():
            directory = artifact_storage.create(job.id)
            data_path = artifact_storage.directory(dataset.storage_key) / "data.parquet"
            if data_path.stat().st_size != dataset.processed_bytes:
                raise OSError("Dataset artifact size verification failed.")
            result = await execute(
                config,
                data_path,
                directory,
                experiment.provenance["feature_schema"],
                update,
                absolute_deadline=deadline,
            )
            final = result["final"]
            if final:
                artifact = directory / "pipeline.joblib"
                with artifact.open("rb") as stream:
                    checksum = hashlib.file_digest(stream, "sha256").hexdigest()
                if (
                    checksum != final["sha256"]
                    or artifact.stat().st_size != final["artifact_bytes"]
                    or artifact.stat().st_size > ARTIFACT_BYTES
                ):
                    raise OSError("Artifact integrity verification failed.")
                session.add(
                    ModelVersion(
                        job_id=job.id,
                        storage_key=job.id,
                        metadata_json={
                            **final,
                            "algorithm": result["winner"],
                            "config": experiment.config,
                            "provenance": experiment.provenance,
                            "split": result["preparation"]["split"],
                            "validation": next(
                                r["evaluation"]
                                for r in result["candidates"]
                                if r["algorithm"] == result["winner"]
                            ),
                        },
                    )
                )
            for candidate in result["candidates"]:
                session.add(
                    CandidateResult(
                        job_id=job.id, algorithm=candidate["algorithm"], result=candidate
                    )
                )
            result["duration_seconds"] = monotonic() - execution_started
            job.status, job.result = result["status"], result
            job.stage = "Completed" if final else result["error"] or "Failed"
            job.logs = [*job.logs, job.stage]
            if not final:
                await asyncio.to_thread(artifact_storage.delete, job.id)
            await session.commit()

        try:
            await asyncio.wait_for(perform(), timeout=config.budget_seconds)
        except BaseException as exc:
            await session.rollback()
            # The transaction may have committed even if a connection dropped. Consult durable state.
            stored = await session.get(Job, job_id)
            if stored and stored.status == "running":
                stored.status = (
                    "interrupted" if isinstance(exc, asyncio.CancelledError) else "failed"
                )
                stored.stage = (
                    "Execution budget expired during publication."
                    if isinstance(exc, TimeoutError)
                    else "Execution interrupted or private artifact publication failed."
                )
                stored.logs = [*stored.logs, stored.stage]
                await asyncio.to_thread(artifact_storage.delete, stored.id)
                await session.commit()
            if isinstance(exc, asyncio.CancelledError):
                raise
            if isinstance(exc, (OSError, TimeoutError)):
                await session.refresh(user)
                return await details(
                    session, await experiment_for(session, user, project_id, experiment_id)
                )
            raise
        return await details(session, experiment)


@router.delete(E)
async def delete_experiment(
    project_id: UUID, experiment_id: UUID, request: Request, session: Db, user: Actor
):
    await experiment_for(session, user, project_id, experiment_id)
    await refresh_interrupted(session, request)
    experiment = await experiment_for(session, user, project_id, experiment_id, lock=True)
    job = await session.scalar(
        select(Job).where(Job.experiment_id == experiment.id).with_for_update()
    )
    if job is not None:
        if job.status == "running":
            raise DomainError(409, "TRAINING_BUSY", "Wait for the execution to finish.")
        try:
            await asyncio.to_thread(storage(request).delete, job.id)
        except OSError as exc:
            raise DomainError(
                503, "CLEANUP_PENDING", "Private artifact cleanup is pending; retry deletion."
            ) from exc
    await session.delete(experiment)
    await session.commit()
    return {"deleted": True}
