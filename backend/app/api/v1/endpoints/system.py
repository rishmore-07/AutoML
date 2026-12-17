from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import JSONResponse

from app.core.config import Settings
from app.core.exceptions import ErrorResponse, error_response
from app.database.health import database_is_ready
from app.database.session import get_session
from app.schemas.system import (
    HealthResponse,
    ReadinessChecks,
    ReadinessResponse,
    RootResponse,
    SystemInfoResponse,
)

probes = APIRouter(tags=["system"])
router = APIRouter(prefix="/system", tags=["system"])


@probes.get("/")
async def root(request: Request) -> RootResponse:
    settings: Settings = request.app.state.settings
    return RootResponse(name=settings.app_name, documentation_url=request.app.docs_url)


@probes.get("/health")
async def health() -> HealthResponse:
    return HealthResponse()


@probes.get("/ready", response_model=ReadinessResponse, responses={503: {"model": ErrorResponse}})
async def ready(
    request: Request, session: Annotated[AsyncSession | None, Depends(get_session)]
) -> ReadinessResponse | JSONResponse:
    if not request.app.state.ready:
        raise HTTPException(status_code=503)
    if session is None:
        return error_response(
            503, "DATABASE_NOT_CONFIGURED", "Database is not configured.", request.state.request_id
        )
    if not await database_is_ready(session):
        return error_response(
            503, "DATABASE_UNAVAILABLE", "Database is unavailable.", request.state.request_id
        )
    return ReadinessResponse(checks=ReadinessChecks())


@router.get("/info")
async def system_info(request: Request) -> SystemInfoResponse:
    settings: Settings = request.app.state.settings
    return SystemInfoResponse(
        name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        capabilities=["health", "readiness", "system_info"],
    )
