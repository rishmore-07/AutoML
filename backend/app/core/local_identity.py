"""Isolated test issuer CLI. No HTTP token issuance or password database."""

import argparse
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt

from app.core.auth import AUDIENCE, LOCAL_ISSUER
from app.core.config import Settings

SUBJECTS = {
    "alice": UUID("00000000-0000-4000-8000-000000000001"),
    "bob": UUID("00000000-0000-4000-8000-000000000002"),
}


def issue_token(settings: Settings, identity: str) -> str:
    if (
        settings.app_env not in {"development", "test"}
        or settings.auth_mode != "local-test"
        or not settings.local_identity_secret
    ):
        raise RuntimeError("Local identity issuance is disabled.")
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(SUBJECTS[identity]),
            "iss": LOCAL_ISSUER,
            "aud": AUDIENCE,
            "role": "authenticated",
            "iat": now,
            "exp": now + timedelta(hours=1),
        },
        settings.local_identity_secret.get_secret_value(),
        algorithm="HS256",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Issue a short-lived isolated local access token.")
    parser.add_argument("identity", choices=SUBJECTS)
    print(issue_token(Settings(), parser.parse_args().identity))
