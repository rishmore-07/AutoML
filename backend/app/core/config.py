import json
import re
from ipaddress import IPv6Address, ip_address
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

AppEnvironment = Literal["development", "test", "staging", "production"]
LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
DEPLOYMENT_ENVIRONMENTS = {"staging", "production"}
ORIGIN_ERROR = "CORS_ALLOWED_ORIGINS must be a JSON array of exact HTTP(S) origins."


def is_local_host(host: str) -> bool:
    host = host.lower().rstrip(".")
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        address = ip_address(host)
    except ValueError:
        # Reject ambiguous numeric hosts that URL parsers can reinterpret as IPv4.
        return re.fullmatch(r"(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+))*", host) is not None
    if isinstance(address, IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_loopback or address.is_unspecified


class DatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    app_env: AppEnvironment = "development"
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
            raw_url = value.get_secret_value()
            url = make_url(raw_url)
        except (ArgumentError, ValueError):
            raise ValueError("Set DATABASE_URL to a valid PostgreSQL connection URL.") from None
        if (
            url.drivername != "postgresql+psycopg"
            or not url.host
            or not url.database
            or re.search(r"[\s/\\@#,]", url.host)
            or re.search(r"[\s#]", raw_url)
            or (url.port is not None and not 1 <= url.port <= 65535)
        ):
            raise ValueError(
                "DATABASE_URL must use postgresql+psycopg with a host, database, and valid port."
            )
        return value

    @model_validator(mode="after")
    def validate_deployment_database(self) -> Self:
        if self.app_env not in DEPLOYMENT_ENVIRONMENTS:
            return self
        if self.database_url is None:
            raise ValueError("Set DATABASE_URL for staging and production.")
        url = make_url(self.database_url.get_secret_value())
        if not url.username or not url.password or is_local_host(url.host or ""):
            raise ValueError("Deployment DATABASE_URL requires credentials and a non-local host.")
        if url.query.get("sslmode") != "verify-full" or url.query.keys() - {
            "sslmode",
            "sslrootcert",
        }:
            raise ValueError(
                "Deployment DATABASE_URL requires sslmode=verify-full and a trusted CA."
            )
        return self


class Settings(DatabaseSettings):
    app_name: str = Field(default="AutoML Studio", min_length=1)
    app_version: str = Field(default="0.1.0", min_length=1)
    debug: bool = False
    log_level: LogLevel | None = None
    api_v1_prefix: str = "/api/v1"
    cors_allowed_origins: Annotated[tuple[str, ...] | None, NoDecode] = None

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_prefix(cls, value: str) -> str:
        if not re.fullmatch(r"(?:/[A-Za-z0-9_-]+)+", value):
            raise ValueError("Use an absolute API prefix without a trailing slash.")
        return value

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def parse_origins(cls, origins: object) -> object:
        if not isinstance(origins, str):
            return origins
        try:
            decoded = json.loads(origins)
        except ValueError:
            raise ValueError(ORIGIN_ERROR) from None
        if not isinstance(decoded, list):
            raise ValueError(ORIGIN_ERROR)
        return decoded

    @field_validator("cors_allowed_origins")
    @classmethod
    def validate_origins(cls, origins: tuple[str, ...] | None) -> tuple[str, ...] | None:
        for origin in origins or ():
            try:
                parsed = urlsplit(origin)
                port = parsed.port
            except ValueError:
                raise ValueError(ORIGIN_ERROR) from None
            if (
                re.search(r"[\s*?#\\%]", origin)
                or not origin.startswith(("http://", "https://"))
                or not parsed.hostname
                or parsed.username is not None
                or parsed.path
                or parsed.netloc.endswith(":")
                or port == 0
            ):
                raise ValueError(ORIGIN_ERROR)
        return origins

    @model_validator(mode="after")
    def validate_deployment_settings(self) -> Self:
        if self.app_env in DEPLOYMENT_ENVIRONMENTS:
            if self.debug or self.log_level == "DEBUG":
                raise ValueError("Debug logging is disabled in staging and production.")
            if self.cors_allowed_origins is None:
                raise ValueError("Set CORS_ALLOWED_ORIGINS explicitly (use [] to disable CORS).")
            if any(
                not origin.startswith("https://") or is_local_host(urlsplit(origin).hostname or "")
                for origin in self.cors_allowed_origins
            ):
                raise ValueError("Deployment CORS origins must use HTTPS and non-local hosts.")
        return self

    @property
    def allowed_origins(self) -> tuple[str, ...]:
        if self.cors_allowed_origins is not None:
            return self.cors_allowed_origins
        return ("http://localhost:3000",) if self.app_env == "development" else ()

    @property
    def docs_enabled(self) -> bool:
        return self.app_env in {"development", "test"}
