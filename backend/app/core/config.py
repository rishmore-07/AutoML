import re
from typing import Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

AppEnvironment = Literal["development", "test", "staging", "production"]
LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_name: str = Field(default="AutoML Studio", min_length=1)
    app_version: str = Field(default="0.1.0", min_length=1)
    app_env: AppEnvironment = "development"
    debug: bool = False
    log_level: LogLevel | None = None
    api_v1_prefix: str = "/api/v1"
    cors_allowed_origins: tuple[str, ...] | None = None
    database_url: SecretStr | None = None
    database_pool_size: int = Field(default=5, ge=1, le=30)
    database_max_overflow: int = Field(default=2, ge=0, le=10)
    database_pool_timeout: float = Field(default=10, gt=0, le=60)
    database_connect_timeout: int = Field(default=5, ge=2, le=30)
    database_pool_recycle: int = Field(default=1800, ge=1)
    database_statement_timeout: int = Field(default=5000, ge=50, le=60000)

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        try:
            url = make_url(value.get_secret_value())
        except (ArgumentError, ValueError):
            raise ValueError("Set DATABASE_URL to a valid PostgreSQL connection URL.") from None
        if url.drivername != "postgresql+psycopg" or not url.host or not url.database:
            raise ValueError("DATABASE_URL must use postgresql+psycopg with a host and database.")
        return value

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_prefix(cls, value: str) -> str:
        if not re.fullmatch(r"(?:/[A-Za-z0-9_-]+)+", value):
            raise ValueError("Use an absolute API prefix without a trailing slash.")
        return value

    @field_validator("cors_allowed_origins")
    @classmethod
    def validate_origins(cls, origins: tuple[str, ...] | None) -> tuple[str, ...] | None:
        for origin in origins or ():
            if re.search(r"[\s*?#]", origin):
                raise ValueError("CORS entries must be explicit HTTP(S) origins.")
            parsed = urlsplit(origin)
            # Accessing port also validates a supplied port number.
            _ = parsed.port
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.path
            ):
                raise ValueError("CORS entries must be explicit HTTP(S) origins.")
        return origins

    @model_validator(mode="after")
    def validate_deployment_settings(self) -> Self:
        if self.app_env in {"staging", "production"}:
            if self.debug or self.log_level == "DEBUG":
                raise ValueError("Debug logging is disabled in staging and production.")
            if any(not origin.startswith("https://") for origin in self.allowed_origins):
                raise ValueError("Deployment CORS origins must use HTTPS.")
        return self

    @property
    def allowed_origins(self) -> tuple[str, ...]:
        if self.cors_allowed_origins is not None:
            return self.cors_allowed_origins
        return ("http://localhost:3000",) if self.app_env == "development" else ()

    @property
    def docs_enabled(self) -> bool:
        return self.app_env in {"development", "test"}
