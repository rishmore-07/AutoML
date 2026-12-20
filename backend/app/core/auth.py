from dataclasses import dataclass
from uuid import UUID

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings
from app.core.exceptions import DomainError

LOCAL_ISSUER = "urn:automl-studio:isolated-test-issuer"
AUDIENCE = "authenticated"
bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Identity:
    issuer: str
    subject: UUID


def unauthorized() -> DomainError:
    return DomainError(401, "UNAUTHENTICATED", "Sign in with a valid access token.")


class TokenVerifier:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.jwks = (
            jwt.PyJWKClient(
                f"{settings.auth_issuer}/.well-known/jwks.json",
                lifespan=60,
                timeout=3,
                cache_keys=False,
            )
            if settings.auth_mode == "supabase"
            else None
        )

    def verify(self, token: str) -> Identity:
        if not token or len(token) > 8192:
            raise unauthorized()
        try:
            header = jwt.get_unverified_header(token)
            if self.settings.auth_mode == "local-test" and self.settings.local_identity_secret:
                if header.get("alg") != "HS256":
                    raise unauthorized()
                key = self.settings.local_identity_secret.get_secret_value()
                issuer = LOCAL_ISSUER
                algorithms = ["HS256"]
            elif self.jwks is not None and self.settings.auth_issuer:
                algorithms = ["ES256", "RS256"]
                if header.get("alg") not in algorithms or not isinstance(header.get("kid"), str):
                    raise unauthorized()
                key = self.jwks.get_signing_key_from_jwt(token).key
                issuer = self.settings.auth_issuer
            else:
                raise unauthorized()
            claims = jwt.decode(
                token,
                key,
                algorithms=algorithms,
                audience=AUDIENCE,
                issuer=issuer,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            )
            if claims.get("role") != "authenticated":
                raise unauthorized()
            return Identity(issuer, UUID(claims["sub"]))
        except (jwt.PyJWTError, ValueError, TypeError, KeyError, OSError) as exc:
            raise unauthorized() from exc


async def require_identity(
    request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)
) -> Identity:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise unauthorized()
    return await run_in_threadpool(request.app.state.token_verifier.verify, credentials.credentials)
