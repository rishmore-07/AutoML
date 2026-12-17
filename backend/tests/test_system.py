from uuid import UUID

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.logging import logger
from app.main import create_app
from app.schemas.system import HealthResponse, RootResponse, SystemInfoResponse

pytestmark = pytest.mark.anyio


@pytest.mark.parametrize(
    ("path", "schema", "body"),
    [
        (
            "/",
            RootResponse,
            {"name": "AutoML Studio", "api_version": "v1", "documentation_url": "/docs"},
        ),
        ("/health", HealthResponse, {"status": "healthy", "service": "automl-studio-api"}),
        (
            "/api/v1/system/info",
            SystemInfoResponse,
            {
                "name": "AutoML Studio",
                "version": "0.1.0",
                "api_version": "v1",
                "environment": "development",
                "capabilities": ["health", "readiness", "system_info"],
            },
        ),
    ],
)
async def test_system_endpoints(client, path, schema, body):
    response = await client.get(path)
    assert response.status_code == 200
    assert schema.model_validate(response.json()).model_dump() == body
    assert response.json() == body


async def test_startup_gates_readiness_and_shutdown_resets_it():
    application = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    transport = ASGITransport(app=application)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/ready")
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
        assert (await client.get("/health")).status_code == 200

        async with application.router.lifespan_context(application):
            response = await client.get("/ready")
            assert response.status_code == 503
            assert response.json()["error"]["code"] == "DATABASE_NOT_CONFIGURED"
            assert (await client.get("/health")).status_code == 200

        assert (await client.get("/ready")).status_code == 503


async def test_docs_and_openapi(client):
    assert (await client.get("/docs")).status_code == 200
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    assert "/api/v1/system/info" in response.json()["paths"]
    assert "SystemInfoResponse" in response.json()["components"]["schemas"]


def test_database_settings_hide_credentials_and_require_psycopg():
    settings = Settings(
        _env_file=None, database_url="postgresql+psycopg://test:example-only@localhost/studio"
    )
    assert "example-only" not in repr(settings)
    with pytest.raises(ValidationError) as invalid:
        Settings(_env_file=None, database_url="postgresql://test:example-only@localhost/studio")
    assert "example-only" not in str(invalid.value)


async def test_production_hides_docs_and_defaults_to_no_cors(make_client):
    settings = Settings(_env_file=None, app_env="production")
    async with make_client(create_app(settings)) as client:
        assert (await client.get("/")).json()["documentation_url"] is None
        assert (await client.get("/docs")).status_code == 404
        assert (await client.get("/openapi.json")).status_code == 404
        response = await client.get("/health", headers={"Origin": "http://localhost:3000"})
        assert "Access-Control-Allow-Origin" not in response.headers


async def test_unknown_route_is_correlated_json(client):
    request_id = "studio-check.42"
    response = await client.get("/unknown", headers={"X-Request-ID": request_id})
    assert response.status_code == 404
    assert response.headers["X-Request-ID"] == request_id
    assert response.json() == {
        "error": {"code": "NOT_FOUND", "message": "Not Found", "request_id": request_id}
    }


async def test_invalid_request_id_is_replaced(client):
    response = await client.get("/health", headers={"X-Request-ID": "invalid id"})
    request_id = response.headers["X-Request-ID"]
    assert UUID(request_id).hex == request_id


async def test_request_logs_full_static_paths_and_masks_unmatched_input(client, monkeypatch):
    events = []

    def capture(event, *, extra=None):
        if event == "request.completed":
            events.append(extra)

    monkeypatch.setattr(logger, "info", capture)
    await client.get("/api/v1/system/info?private=sentinel", headers={"X-Request-ID": "log-42"})
    await client.get("/docs")
    await client.get("/unmatched-private-path?private=sentinel")

    assert [entry["path"] for entry in events] == ["/api/v1/system/info", "/docs", "<unmatched>"]
    assert [entry["status"] for entry in events] == [200, 200, 404]
    assert events[0]["request_id"] == "log-42"
    assert events[0]["method"] == "GET"
    assert events[0]["duration_ms"] >= 0


async def test_method_not_allowed_preserves_allow_header(client):
    response = await client.post("/health")
    assert response.status_code == 405
    assert response.headers["allow"] == "GET"
    assert response.json()["error"]["code"] == "METHOD_NOT_ALLOWED"


async def test_validation_and_http_errors_omit_private_data(make_client):
    application = create_app(Settings(_env_file=None, app_env="test"))

    @application.get("/validation-probe")
    async def validation_probe(count: int) -> int:
        return count

    @application.get("/http-probe")
    async def http_probe() -> None:
        raise HTTPException(401, detail="private detail", headers={"WWW-Authenticate": "Bearer"})

    async with make_client(application) as client:
        response = await client.get("/validation-probe", params={"count": "private input"})
        assert response.status_code == 422
        assert response.json()["error"] == {
            "code": "VALIDATION_ERROR",
            "message": "Request validation failed.",
            "request_id": response.headers["X-Request-ID"],
            "details": [{"source": "query", "type": "int_parsing"}],
        }
        assert "private input" not in response.text

        response = await client.get("/http-probe")
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"
        assert "private detail" not in response.text


async def test_unexpected_error_keeps_correlation_and_cors_without_private_details(make_client):
    settings = Settings(
        _env_file=None, app_env="development", cors_allowed_origins=("http://localhost:3000",)
    )
    application = create_app(settings)

    @application.get("/error-probe")
    async def error_probe() -> None:
        raise RuntimeError("private exception payload")

    async with make_client(application) as client:
        response = await client.get(
            "/error-probe", headers={"X-Request-ID": "failed-42", "Origin": "http://localhost:3000"}
        )

    assert response.status_code == 500
    assert response.headers["X-Request-ID"] == "failed-42"
    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:3000"
    assert response.json() == {
        "error": {
            "code": "INTERNAL_SERVER_ERROR",
            "message": "Internal server error.",
            "request_id": "failed-42",
        }
    }


@pytest.mark.parametrize(
    ("origin", "status"),
    [("http://localhost:3000", 200), ("https://other.example", 400)],
)
async def test_cors_preflight(client, origin, status):
    response = await client.options(
        "/api/v1/system/info",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "x-request-id",
        },
    )
    assert response.status_code == status
    assert response.headers["X-Request-ID"]
    if status == 200:
        assert response.headers["Access-Control-Allow-Origin"] == origin
    else:
        assert "Access-Control-Allow-Origin" not in response.headers


async def test_settings_load_from_environment_and_mount_prefix(monkeypatch, make_client):
    monkeypatch.setenv("APP_NAME", "Studio QA")
    monkeypatch.setenv("APP_VERSION", "0.1.9")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", '["https://qa.example"]')
    monkeypatch.setenv("API_V1_PREFIX", "/preview/v1")
    settings = Settings(_env_file=None)
    assert settings.allowed_origins == ("https://qa.example",)

    async with make_client(create_app(settings)) as client:
        response = await client.get(
            "/preview/v1/system/info", headers={"Origin": "https://qa.example"}
        )
        assert response.status_code == 200
        assert response.json()["name"] == "Studio QA"
        assert response.json()["version"] == "0.1.9"
        assert response.headers["Access-Control-Allow-Origin"] == "https://qa.example"
        assert (await client.get("/api/v1/system/info")).status_code == 404


@pytest.mark.parametrize(
    "values",
    [
        {"app_env": "unknown"},
        {"app_env": "production", "debug": True},
        {"app_env": "production", "log_level": "DEBUG"},
        {"app_env": "production", "cors_allowed_origins": ["http://localhost:3000"]},
        {"app_env": "development", "cors_allowed_origins": ["*"]},
        {"app_env": "development", "cors_allowed_origins": ["https://example.com/path"]},
        {"app_env": "development", "api_v1_prefix": "api/v1/"},
    ],
)
def test_invalid_settings_are_rejected(values):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **values)
