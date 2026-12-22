import asyncio
import hashlib
from datetime import UTC, datetime, timedelta
from pathlib import Path
from time import perf_counter
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import Identity, require_identity
from app.core.exceptions import DomainError
from app.database.session import get_session
from app.dataset_processing import recommend_target, resource_estimate
from app.dataset_service import process, processing_slot
from app.models.training import Experiment, Job
from app.models.workspace import Dataset, DatasetProfile, Project, User
from app.schemas.workspace import (
    DatasetPage,
    DatasetResult,
    ProfileResult,
    ProjectInput,
    ProjectPage,
    ProjectPatch,
    ProjectResult,
    TargetInput,
    UserResult,
)
from app.storage import LocalStorage, file_checksum
from app.training.queue import NONTERMINAL

router = APIRouter(tags=["workspace"])


async def database(session: AsyncSession | None = Depends(get_session)) -> AsyncSession:
    if session is None:
        raise DomainError(503, "DATABASE_UNAVAILABLE", "Workspace database is unavailable.")
    return session


Db = Annotated[AsyncSession, Depends(database)]


async def actor(session: Db, identity: Identity = Depends(require_identity)) -> User:
    await session.execute(
        insert(User)
        .values(issuer=identity.issuer, subject=identity.subject, upload_count=0, profile_count=0)
        .on_conflict_do_nothing(constraint="users_identity_unique")
    )
    user = await session.scalar(
        select(User).where(User.issuer == identity.issuer, User.subject == identity.subject)
    )
    await session.commit()
    return user


Actor = Annotated[User, Depends(actor)]


def not_found() -> DomainError:
    return DomainError(404, "NOT_FOUND", "The requested resource is unavailable.")


def busy() -> DomainError:
    return DomainError(
        409, "DATASET_BUSY", "A dataset operation is still in progress. Retry after its deadline."
    )


async def lock_user(session: Db, user: User) -> User:
    return await session.scalar(
        select(User)
        .where(User.id == user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


async def project_for(
    session: Db, user: User, project_id: UUID, *, lock: bool = False, deleting: bool = False
) -> Project:
    query = select(Project).where(Project.id == project_id, Project.owner_id == user.id)
    if not deleting:
        query = query.where(Project.status == "active")
    if lock:
        query = query.with_for_update()
    project = await session.scalar(query)
    if project is None:
        raise not_found()
    return project


async def dataset_for(
    session: Db,
    user: User,
    project_id: UUID,
    dataset_id: UUID,
    *,
    lock: bool = False,
    deleting: bool = False,
) -> Dataset:
    await project_for(session, user, project_id, lock=lock)
    query = select(Dataset).where(Dataset.id == dataset_id, Dataset.project_id == project_id)
    if not deleting:
        query = query.where(Dataset.status != "deleting")
    if lock:
        query = query.with_for_update()
    dataset = await session.scalar(query)
    if dataset is None:
        raise not_found()
    return dataset


def storage(request: Request) -> LocalStorage:
    return LocalStorage(request.app.state.settings.storage_directory)


def active_operation(dataset: Dataset, request: Request) -> bool:
    settings = request.app.state.settings
    deadline = settings.dataset_processing_timeout + settings.dataset_upload_timeout + 30
    return dataset.status in {"validating", "profiling"} and dataset.updated_at > datetime.now(
        UTC
    ) - timedelta(seconds=deadline)


def rate_limit(user: User, kind: Literal["upload", "profile"], limit: int) -> None:
    now = datetime.now(UTC)
    window, count = getattr(user, f"{kind}_window"), getattr(user, f"{kind}_count")
    if window is None or now - window >= timedelta(minutes=1):
        setattr(user, f"{kind}_window", now)
        count = 0
    if count >= limit:
        raise DomainError(
            429, "RATE_LIMITED", "The per-user dataset operation rate limit has been reached."
        )
    setattr(user, f"{kind}_count", count + 1)


@router.get("/auth/config")
async def auth_config(request: Request):
    return {"mode": request.app.state.settings.auth_mode}


@router.get("/me", response_model=UserResult)
async def me(user: Actor):
    return user


@router.get("/me/limits")
async def user_limits(request: Request, user: Actor):
    settings = request.app.state.settings
    return {
        "upload_max_bytes": settings.upload_max_bytes,
        "dataset_max_rows": settings.dataset_max_rows,
        "dataset_max_columns": settings.dataset_max_columns,
        "dataset_max_field_chars": settings.dataset_max_field_chars,
        "dataset_max_row_chars": settings.dataset_max_row_chars,
        "user_storage_bytes": settings.user_storage_bytes,
        "user_dataset_limit": settings.user_dataset_limit,
        "user_project_limit": settings.user_project_limit,
    }


@router.post("/projects", status_code=201, response_model=ProjectResult)
async def create_project(body: ProjectInput, request: Request, session: Db, user: Actor):
    await lock_user(session, user)
    count = await session.scalar(
        select(func.count()).select_from(Project).where(Project.owner_id == user.id)
    )
    if count >= request.app.state.settings.user_project_limit:
        raise DomainError(429, "PROJECT_QUOTA", "The project quota has been reached.")
    project = Project(owner_id=user.id, **body.model_dump())
    session.add(project)
    await session.commit()
    await session.refresh(project)
    return project


@router.get("/projects", response_model=ProjectPage)
async def list_projects(
    session: Db,
    user: Actor,
    offset: int = Query(0, ge=0, le=100_000),
    limit: int = Query(20, ge=1, le=50),
    search: str = Query("", max_length=100),
    sort: Literal["recent", "name"] = "recent",
):
    query = select(Project).where(Project.owner_id == user.id)
    if search.strip():
        query = query.where(
            func.lower(Project.name).contains(search.strip().lower(), autoescape=True)
        )
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    order = func.lower(Project.name) if sort == "name" else Project.created_at.desc()
    items = (
        await session.scalars(query.order_by(order, Project.id).offset(offset).limit(limit))
    ).all()
    return {"items": items, "total": total, "offset": offset, "limit": limit}


@router.get("/projects/{project_id}", response_model=ProjectResult)
async def read_project(project_id: UUID, session: Db, user: Actor):
    return await project_for(session, user, project_id, deleting=True)


@router.patch("/projects/{project_id}", response_model=ProjectResult)
async def edit_project(project_id: UUID, body: ProjectPatch, session: Db, user: Actor):
    project = await project_for(session, user, project_id, lock=True)
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    await session.commit()
    await session.refresh(project)
    return project


@router.delete("/projects/{project_id}")
async def delete_project(project_id: UUID, request: Request, session: Db, user: Actor):
    await lock_user(session, user)
    project = await project_for(session, user, project_id, lock=True, deleting=True)
    if await session.scalar(
        select(Experiment.id).where(Experiment.project_id == project_id).limit(1)
    ):
        raise DomainError(
            409,
            "EXPERIMENTS_EXIST",
            "Delete the project's experiments before deleting its datasets.",
        )
    datasets = (
        await session.scalars(
            select(Dataset).where(Dataset.project_id == project.id).with_for_update()
        )
    ).all()
    if any(active_operation(dataset, request) for dataset in datasets):
        raise busy()
    project.status = "deleting"
    for dataset in datasets:
        dataset.status = "deleting"
    await session.commit()
    try:
        for dataset in datasets:
            await asyncio.to_thread(storage(request).delete, dataset.storage_key)
    except OSError as exc:
        raise DomainError(
            503, "CLEANUP_PENDING", "Private artifact cleanup is pending; retry deletion."
        ) from exc
    await session.execute(delete(Dataset).where(Dataset.project_id == project.id))
    await session.execute(
        delete(Project).where(Project.id == project.id, Project.owner_id == user.id)
    )
    await session.commit()
    return {"deleted": True}


P = "/projects/{project_id}/datasets"
D = P + "/{dataset_id}"


@router.get(P, response_model=DatasetPage)
async def list_datasets(
    project_id: UUID,
    session: Db,
    user: Actor,
    offset: int = Query(0, ge=0, le=100_000),
    limit: int = Query(20, ge=1, le=50),
):
    await project_for(session, user, project_id)
    query = select(Dataset).where(Dataset.project_id == project_id)
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    items = (
        await session.scalars(
            query.order_by(Dataset.created_at.desc(), Dataset.id).offset(offset).limit(limit)
        )
    ).all()
    return {"items": items, "total": total, "offset": offset, "limit": limit}


def validate_filename(filename: str) -> None:
    if (
        not filename.lower().endswith(".csv")
        or any(not ch.isprintable() or ch in "/\\:" for ch in filename)
        or filename.strip() != filename
    ):
        raise DomainError(422, "INVALID_FILENAME", "Select a CSV with a safe, printable filename.")


async def reserve_dataset(
    project_id: UUID, filename: str, request: Request, session: Db, user: User
) -> Dataset:
    settings = request.app.state.settings
    locked = await lock_user(session, user)
    await project_for(session, user, project_id, lock=True)
    count, used = (
        await session.execute(
            select(
                func.count(Dataset.id),
                func.coalesce(
                    func.sum(Dataset.size_bytes + Dataset.processed_bytes + Dataset.reserved_bytes),
                    0,
                ),
            )
            .join(Project, Dataset.project_id == Project.id)
            .where(Project.owner_id == user.id)
        )
    ).one()
    reserve = settings.upload_max_bytes + settings.parquet_max_bytes
    if count >= settings.user_dataset_limit or used + reserve > settings.user_storage_bytes:
        raise DomainError(429, "DATASET_QUOTA", "The dataset or storage quota has been reached.")
    rate_limit(locked, "upload", settings.upload_requests_per_minute)
    dataset = Dataset(project_id=project_id, filename=filename, reserved_bytes=reserve)
    session.add(dataset)
    await session.commit()
    await session.refresh(dataset)
    return dataset


async def receive_csv(
    request: Request, destination: Path, ceiling: int, timeout: int
) -> tuple[int, str]:
    size, digest = 0, hashlib.sha256()
    try:
        async with asyncio.timeout(timeout):
            with destination.open("xb") as output:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > ceiling:
                        raise DomainError(
                            413, "DATASET_TOO_LARGE", "The CSV exceeds the configured upload limit."
                        )
                    digest.update(chunk)
                    await asyncio.to_thread(output.write, chunk)
    except TimeoutError as exc:
        raise DomainError(
            422, "UPLOAD_TIMEOUT", "Upload exceeded the configured deadline."
        ) from exc
    if not size:
        raise DomainError(422, "DATASET_INVALID", "The CSV file is empty.")
    return size, digest.hexdigest()


async def failed_intake(
    session: Db, dataset_id: UUID, key: UUID, request: Request, error: str
) -> None:
    await session.rollback()
    clean = True
    try:
        await asyncio.to_thread(storage(request).delete, key)
    except OSError:
        clean = False
    stored = await session.get(Dataset, dataset_id)
    if stored is not None:
        stored.status = "failed" if clean else "deleting"
        stored.error = error if clean else "Artifact cleanup pending. Retry deletion."
        if clean:
            stored.reserved_bytes = 0
            stored.size_bytes = stored.processed_bytes = 0
            stored.checksum = None
            stored.processed_checksum = None
        await session.commit()


@router.post(P + "/upload", status_code=201, response_model=DatasetResult)
async def upload_dataset(
    project_id: UUID,
    request: Request,
    session: Db,
    user: Actor,
    filename: str = Query(min_length=1, max_length=255),
):
    validate_filename(filename)
    settings = request.app.state.settings
    await project_for(session, user, project_id)
    length = request.headers.get("content-length")
    if length is not None and (
        not length.isascii()
        or not length.isdecimal()
        or len(length) > 12
        or int(length) > settings.upload_max_bytes
    ):
        raise DomainError(413, "DATASET_TOO_LARGE", "The CSV exceeds the configured upload limit.")
    await session.commit()
    async with processing_slot(request):
        dataset = await reserve_dataset(project_id, filename, request, session, user)
        dataset_id, storage_key = dataset.id, dataset.storage_key
        started = perf_counter()
        try:
            directory = await asyncio.to_thread(storage(request).create, dataset.storage_key)
            size, checksum = await receive_csv(
                request,
                directory / "raw.csv",
                settings.upload_max_bytes,
                settings.dataset_upload_timeout,
            )
            upload_seconds = perf_counter() - started
            existing = await session.scalar(
                select(Dataset.id).where(
                    Dataset.project_id == project_id, Dataset.checksum == checksum
                )
            )
            await session.commit()
            if existing is not None:
                raise DomainError(
                    409, "DUPLICATE_DATASET", "This file is already stored in this project."
                )
            result = await process(settings, directory, "ingest")
            await asyncio.to_thread(
                storage(request).publish, storage_key, size, checksum, result["processed_bytes"]
            )
            dataset.size_bytes, dataset.checksum = size, checksum
            dataset.processed_bytes = result["processed_bytes"]
            dataset.processed_checksum = await asyncio.to_thread(
                file_checksum, directory / "data.parquet"
            )
            dataset.row_count, dataset.column_count = result["row_count"], result["column_count"]
            dataset.columns = result["columns"]
            dataset.intake_metrics = {
                "upload_seconds": round(upload_seconds, 4),
                **{
                    key: result[key]
                    for key in (
                        "validation_seconds",
                        "conversion_seconds",
                        "scratch_bytes",
                        "peak_rss_kib",
                    )
                },
            }
            dataset.reserved_bytes = 0
            dataset.status = "ready_for_profiling"
            await session.commit()
            await session.refresh(dataset)
            return dataset
        except BaseException as exc:
            if isinstance(exc, DomainError):
                diagnostic = str(exc.detail)
            elif isinstance(exc, IntegrityError):
                diagnostic = "This dataset has already been stored."
            else:
                diagnostic = "Upload interrupted or storage unavailable."
            await failed_intake(session, dataset_id, storage_key, request, diagnostic)
            if isinstance(exc, IntegrityError):
                raise DomainError(409, "DUPLICATE_DATASET", diagnostic) from exc
            if isinstance(exc, OSError):
                raise DomainError(503, "STORAGE_UNAVAILABLE", diagnostic) from exc
            raise


@router.get(D, response_model=DatasetResult)
async def read_dataset(project_id: UUID, dataset_id: UUID, session: Db, user: Actor):
    return await dataset_for(session, user, project_id, dataset_id, deleting=True)


def ready_artifact(dataset: Dataset) -> None:
    if dataset.status not in {"ready_for_profiling", "ready", "profiling"}:
        raise DomainError(
            409, "DATASET_UNAVAILABLE", "A validated dataset artifact is not available."
        )


@router.get(D + "/preview")
async def dataset_preview(
    project_id: UUID,
    dataset_id: UUID,
    request: Request,
    session: Db,
    user: Actor,
    offset: int = Query(0, ge=0, le=25_000),
    limit: int = Query(20, ge=1, le=25),
):
    dataset = await dataset_for(session, user, project_id, dataset_id)
    ready_artifact(dataset)
    await session.commit()
    async with processing_slot(request):
        result = await process(
            request.app.state.settings,
            storage(request).directory(dataset.storage_key),
            "preview",
            offset=offset,
            count=limit,
        )
    result["cells_truncated"] = any(
        isinstance(value, str) and len(value) > 512 for row in result["rows"] for value in row
    )
    result["rows"] = [
        [value[:512] if isinstance(value, str) else value for value in row]
        for row in result["rows"]
    ]
    result["total"] = dataset.row_count
    return result


@router.get(D + "/download")
async def download_dataset(
    project_id: UUID, dataset_id: UUID, request: Request, session: Db, user: Actor
):
    dataset = await dataset_for(session, user, project_id, dataset_id)
    ready_artifact(dataset)
    path = storage(request).directory(dataset.storage_key) / "raw.csv"
    if not path.is_file():
        raise not_found()
    return FileResponse(
        path,
        filename=dataset.filename,
        media_type="application/octet-stream",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"},
    )


async def profile_for(session: Db, dataset_id: UUID) -> DatasetProfile | None:
    return await session.scalar(
        select(DatasetProfile).where(DatasetProfile.dataset_id == dataset_id)
    )


@router.get(D + "/profile", response_model=ProfileResult)
async def read_profile(project_id: UUID, dataset_id: UUID, session: Db, user: Actor):
    dataset = await dataset_for(session, user, project_id, dataset_id)
    existing = await profile_for(session, dataset.id)
    if existing is None:
        raise not_found()
    return existing


@router.post(D + "/profile", response_model=ProfileResult)
async def generate_profile(
    project_id: UUID, dataset_id: UUID, request: Request, session: Db, user: Actor
):
    await dataset_for(session, user, project_id, dataset_id)
    await session.commit()
    async with processing_slot(request):
        locked = await lock_user(session, user)
        dataset = await dataset_for(session, user, project_id, dataset_id, lock=True)
        ready_artifact(dataset)
        existing = await profile_for(session, dataset.id)
        if existing is not None:
            return existing
        if active_operation(dataset, request):
            raise busy()
        settings = request.app.state.settings
        rate_limit(locked, "profile", settings.profile_requests_per_minute)
        dataset.status, dataset.error = "profiling", None
        metadata = {
            "rows": dataset.row_count,
            "columns": dataset.columns,
            "size_bytes": dataset.size_bytes,
            "processed_bytes": dataset.processed_bytes,
        }
        await session.commit()
        try:
            result = await process(
                settings,
                storage(request).directory(dataset.storage_key),
                "profile",
                metadata=metadata,
            )
            profile = DatasetProfile(dataset_id=dataset.id, statistics=result)
            session.add(profile)
            dataset.status = "ready"
            await session.commit()
            await session.refresh(profile)
            return profile
        except BaseException as exc:
            await session.rollback()
            stored = await session.get(Dataset, dataset_id)
            if stored is not None:
                stored.status = "ready_for_profiling"
                stored.error = (
                    str(exc.detail)
                    if isinstance(exc, DomainError)
                    else "Profiling interrupted. Retry profiling."
                )
                await session.commit()
            raise


async def target_analysis(session: Db, dataset: Dataset, column: str) -> dict:
    existing = await profile_for(session, dataset.id)
    if existing is None:
        raise DomainError(409, "PROFILE_REQUIRED", "Generate a profile before selecting a target.")
    selected = next(
        (item for item in existing.statistics["columns"] if item["name"] == column), None
    )
    if selected is None:
        raise DomainError(422, "INVALID_TARGET", "Select an existing column.")
    analysis = recommend_target(selected, existing.statistics["rows"])
    analysis["resource_estimates"] = resource_estimate(
        [item for item in existing.statistics["columns"] if item["name"] != column],
        existing.statistics["rows"],
        existing.statistics["raw_bytes"],
    )
    return analysis


@router.get(D + "/target")
async def inspect_target(
    project_id: UUID,
    dataset_id: UUID,
    session: Db,
    user: Actor,
    column: str = Query(min_length=1, max_length=128),
):
    dataset = await dataset_for(session, user, project_id, dataset_id)
    return await target_analysis(session, dataset, column)


@router.patch(D + "/target", response_model=DatasetResult)
async def confirm_target(
    project_id: UUID, dataset_id: UUID, body: TargetInput, session: Db, user: Actor
):
    dataset = await dataset_for(session, user, project_id, dataset_id, lock=True)
    if (body.column, body.task) != (dataset.target_column, dataset.task) and await session.scalar(
        select(Job.id)
        .join(Experiment)
        .where(Experiment.dataset_id == dataset.id, Job.status.in_(NONTERMINAL))
        .limit(1)
    ):
        raise DomainError(
            409, "TRAINING_BUSY", "Cancel or finish queued training before changing the target."
        )
    analysis = await target_analysis(session, dataset, body.column)
    if (
        not analysis["supported"]
        or (body.task == "regression" and analysis["type"] != "numerical")
        or (body.task == "classification" and analysis["distinct"] > 20)
    ):
        raise DomainError(
            422,
            "INVALID_TARGET",
            "The selected target and task are outside supported Phase 2 target analysis limits.",
        )
    dataset.target_column, dataset.task = body.column, body.task
    await session.commit()
    await session.refresh(dataset)
    return dataset


@router.delete(D)
async def delete_dataset(
    project_id: UUID, dataset_id: UUID, request: Request, session: Db, user: Actor
):
    dataset = await dataset_for(session, user, project_id, dataset_id, lock=True, deleting=True)
    if await session.scalar(
        select(Experiment.id).where(Experiment.dataset_id == dataset_id).limit(1)
    ):
        raise DomainError(
            409, "EXPERIMENTS_EXIST", "Delete experiments referencing this dataset before deletion."
        )
    if active_operation(dataset, request):
        raise busy()
    dataset.status = "deleting"
    await session.commit()
    try:
        await asyncio.to_thread(storage(request).delete, dataset.storage_key)
    except OSError as exc:
        raise DomainError(
            503, "CLEANUP_PENDING", "Artifact cleanup is pending; retry deletion."
        ) from exc
    await session.execute(
        delete(Dataset).where(Dataset.id == dataset_id, Dataset.project_id == project_id)
    )
    await session.commit()
    return {"deleted": True}
