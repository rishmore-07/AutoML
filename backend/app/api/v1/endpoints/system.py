from fastapi import APIRouter, HTTPException, Request

from app.core.config import Settings
from app.core.exceptions import ErrorResponse
from app.schemas.system import HealthResponse, ReadinessResponse, RootResponse, SystemInfoResponse

probes = APIRouter(tags=["system"])
router = APIRouter(prefix="/system", tags=["system"])


@probes.get("/")
async def root(request: Request) -> RootResponse:
    settings: Settings = request.app.state.settings
    return RootResponse(name=settings.app_name, documentation_url=request.app.docs_url)


@probes.get("/health")
async def health() -> HealthResponse:
    return HealthResponse()


@probes.get("/ready", responses={503: {"model": ErrorResponse}})
async def ready(request: Request) -> ReadinessResponse:
    if not request.app.state.ready:
        raise HTTPException(status_code=503)
    return ReadinessResponse(checks={"application": "ready"})


@router.get("/info")
async def system_info(request: Request) -> SystemInfoResponse:
    settings: Settings = request.app.state.settings
    return SystemInfoResponse(
        name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        capabilities=["health", "readiness", "system_info"],
    )
