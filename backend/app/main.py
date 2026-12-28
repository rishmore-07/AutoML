import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.middleware.cors import CORSMiddleware

from app.api.v1.endpoints.system import probes
from app.api.v1.router import router as v1_router
from app.core.auth import TokenVerifier
from app.core.config import Settings
from app.core.exceptions import (
    JsonBodyLimitMiddleware,
    UnexpectedErrorMiddleware,
    handle_http_error,
    handle_validation_error,
)
from app.core.logging import REQUEST_ID_HEADER, RequestContextMiddleware, configure_logging, logger
from app.database.engine import create_database_engine
from app.database.health import DatabaseReadiness
from app.database.session import create_session_factory


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    settings: Settings = application.state.settings
    configure_logging(settings.log_level or ("DEBUG" if settings.debug else "INFO"))
    engine = create_database_engine(settings) if settings.database_url is not None else None
    session_factory = create_session_factory(engine) if engine is not None else None
    database_readiness = DatabaseReadiness(session_factory) if session_factory is not None else None
    application.state.session_factory = session_factory
    application.state.database_readiness = database_readiness
    application.state.ready = True
    logger.info("application.started")
    try:
        yield
    finally:
        application.state.ready = False
        application.state.session_factory = None
        application.state.database_readiness = None
        try:
            if database_readiness is not None:
                await database_readiness.close()
        finally:
            if engine is not None:
                await engine.dispose()
        logger.info("application.stopped")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings()
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="System endpoints for the AutoML Studio API.",
        lifespan=lifespan,
        docs_url="/docs" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        redoc_url=None,
    )
    application.state.settings = settings
    application.state.token_verifier = TokenVerifier(settings)
    application.state.dataset_slot = asyncio.Semaphore(1)
    application.state.agent_slots = asyncio.Semaphore(settings.ai_max_concurrent_requests)
    application.state.ready = False
    application.state.session_factory = None
    application.state.database_readiness = None
    application.include_router(probes)
    application.include_router(v1_router, prefix=settings.api_v1_prefix)
    application.add_exception_handler(HTTPException, handle_http_error)
    application.add_exception_handler(RequestValidationError, handle_validation_error)

    # Request IDs cover preflight responses, and CORS headers cover handled server errors.
    application.add_middleware(UnexpectedErrorMiddleware)
    application.add_middleware(JsonBodyLimitMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=[REQUEST_ID_HEADER, "Authorization", "Content-Type", "Idempotency-Key"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    application.add_middleware(RequestContextMiddleware)
    return application


app = create_app()
