from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@asynccontextmanager
async def running_client(application: FastAPI) -> AsyncIterator[AsyncClient]:
    async with (
        application.router.lifespan_context(application),
        AsyncClient(
            transport=ASGITransport(app=application), base_url="http://testserver"
        ) as client,
    ):
        yield client


@pytest.fixture
def make_client():
    return running_client


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    settings = Settings(
        _env_file=None, app_env="development", cors_allowed_origins=("http://localhost:3000",)
    )
    async with running_client(create_app(settings)) as test_client:
        yield test_client
