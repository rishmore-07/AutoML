import pytest
from pydantic import ValidationError

from app.core.config import DatabaseSettings, Settings

DEPLOYMENT_URL = (
    "postgresql+psycopg://studio:example-only@db.example.test/studio?sslmode=verify-full"
)


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"database_url": None}, "Set DATABASE_URL"),
        ({"cors_allowed_origins": None}, "Set CORS_ALLOWED_ORIGINS"),
        ({"debug": True}, "Debug logging"),
        ({"log_level": "DEBUG"}, "Debug logging"),
        ({"cors_allowed_origins": ["http://frontend.example.test"]}, "use HTTPS"),
        ({"cors_allowed_origins": ["https://app.localhost."]}, "non-local hosts"),
        ({"cors_allowed_origins": ["https://127.1"]}, "non-local hosts"),
        ({"cors_allowed_origins": ["https://[::ffff:127.0.0.1]"]}, "non-local hosts"),
        (
            {"database_url": DEPLOYMENT_URL.replace("db.example.test", "127.0.0.1")},
            "non-local host",
        ),
        ({"database_url": DEPLOYMENT_URL.replace(":example-only", "")}, "requires credentials"),
        ({"database_url": DEPLOYMENT_URL.replace("verify-full", "require")}, "sslmode=verify-full"),
        ({"database_url": f"{DEPLOYMENT_URL}&host=localhost"}, "sslmode=verify-full"),
    ],
)
def test_deployment_settings_reject_missing_or_unsafe_values(overrides, message):
    values = {
        "app_env": "production",
        "database_url": DEPLOYMENT_URL,
        "cors_allowed_origins": ["https://frontend.example.test"],
        **overrides,
    }
    with pytest.raises(ValidationError, match=message) as failure:
        Settings(_env_file=None, **values)
    assert "example-only" not in str(failure.value)


def test_valid_production_configuration_and_migration_database(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DATABASE_URL", DEPLOYMENT_URL)
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", '["https://frontend.example.test"]')
    api = Settings(_env_file=None)
    assert api.allowed_origins == ("https://frontend.example.test",)
    assert api.debug is False and api.docs_enabled is False
    monkeypatch.delenv("CORS_ALLOWED_ORIGINS")
    assert DatabaseSettings(_env_file=None).database_url == api.database_url


def test_process_environment_precedes_dotenv(monkeypatch, tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text('APP_NAME="Dotenv Studio"\nAPP_ENV=development\n', encoding="utf-8")
    monkeypatch.setenv("APP_ENV", "test")
    settings = Settings(_env_file=env_file)
    assert settings.app_name == "Dotenv Studio"
    assert settings.app_env == "test"
    assert settings.allowed_origins == ()


def test_malformed_cors_environment_produces_a_safe_diagnostic(monkeypatch):
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", 'invalid ["example-only"]')
    with pytest.raises(ValidationError, match="CORS_ALLOWED_ORIGINS") as failure:
        Settings(_env_file=None)
    assert "example-only" not in str(failure.value)


@pytest.mark.parametrize(
    "values",
    [
        {"database_url": "postgresql+psycopg://studio:example-only@localhost:65536/studio"},
        {"database_url": "postgresql+psycopg://studio:example-only@localhost"},
        {"database_pool_size": 0},
        {"database_max_overflow": 11},
        {"database_pool_timeout": 61},
        {"database_connect_timeout": 31},
        {"database_pool_recycle": 0},
        {"database_statement_timeout": 60001},
    ],
)
def test_pool_connection_and_statement_bounds(values):
    with pytest.raises(ValidationError) as failure:
        Settings(_env_file=None, **values)
    assert "example-only" not in str(failure.value)
