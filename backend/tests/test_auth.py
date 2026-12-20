from datetime import UTC, datetime, timedelta
from secrets import token_hex
from uuid import uuid4

import jwt
import pytest
from pydantic import ValidationError

from app.core.auth import AUDIENCE, LOCAL_ISSUER, TokenVerifier
from app.core.config import Settings
from app.core.exceptions import DomainError
from app.core.local_identity import SUBJECTS, issue_token


@pytest.fixture
def local_settings():
    return Settings(
        _env_file=None, app_env="test", auth_mode="local-test", local_identity_secret=token_hex(32)
    )


def test_verified_signed_local_identity(local_settings):
    token = issue_token(local_settings, "alice")
    identity = TokenVerifier(local_settings).verify(token)
    assert identity.subject == SUBJECTS["alice"]
    assert identity.issuer == LOCAL_ISSUER


@pytest.mark.parametrize(
    "change", ["signature", "expired", "issuer", "audience", "role", "unsigned", "subject"]
)
def test_rejects_invalid_tokens(local_settings, change):
    now = datetime.now(UTC)
    claims = {
        "sub": str(uuid4()),
        "iss": LOCAL_ISSUER,
        "aud": AUDIENCE,
        "role": "authenticated",
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    key, algorithm = local_settings.local_identity_secret.get_secret_value(), "HS256"
    if change == "signature":
        key = token_hex(32)
    if change == "expired":
        claims["exp"] = now - timedelta(seconds=1)
    if change == "issuer":
        claims["iss"] = "https://untrusted.example"
    if change == "audience":
        claims["aud"] = "other"
    if change == "role":
        claims["role"] = "service_role"
    if change == "subject":
        claims["sub"] = "arbitrary-user"
    if change == "unsigned":
        key, algorithm = "", "none"
    with pytest.raises(DomainError) as failure:
        TokenVerifier(local_settings).verify(jwt.encode(claims, key, algorithm=algorithm))
    assert failure.value.status_code == 401


def test_production_rejects_local_test_mode():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            app_env="production",
            database_url="postgresql+psycopg://user:pass@db.example/db?sslmode=verify-full",
            cors_allowed_origins=(),
            auth_mode="local-test",
            local_identity_secret=token_hex(32),
        )


def test_supabase_asymmetric_signature(local_settings, monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    private = ec.generate_private_key(ec.SECP256R1())
    settings = Settings(
        _env_file=None,
        app_env="test",
        auth_mode="supabase",
        auth_issuer="https://identity.example/auth/v1",
    )
    verifier = TokenVerifier(settings)
    from types import SimpleNamespace

    monkeypatch.setattr(
        verifier.jwks,
        "get_signing_key_from_jwt",
        lambda _: SimpleNamespace(key=private.public_key()),
    )
    now = datetime.now(UTC)
    subject = uuid4()
    claims = {
        "sub": str(subject),
        "iss": settings.auth_issuer,
        "aud": AUDIENCE,
        "role": "authenticated",
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    token = jwt.encode(claims, private, algorithm="ES256", headers={"kid": "test-key"})
    assert verifier.verify(token).subject == subject
    with pytest.raises(DomainError):
        verifier.verify(issue_token(local_settings, "alice"))
