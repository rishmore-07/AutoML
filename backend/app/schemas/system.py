from typing import Literal

from pydantic import BaseModel

from app.core.config import AppEnvironment


class RootResponse(BaseModel):
    name: str
    api_version: Literal["v1"] = "v1"
    documentation_url: str | None


class HealthResponse(BaseModel):
    status: Literal["healthy"] = "healthy"
    service: Literal["automl-studio-api"] = "automl-studio-api"


class ReadinessResponse(BaseModel):
    status: Literal["ready"] = "ready"
    checks: dict[str, Literal["ready"]]


class SystemInfoResponse(BaseModel):
    name: str
    version: str
    api_version: Literal["v1"] = "v1"
    environment: AppEnvironment
    capabilities: list[str]
