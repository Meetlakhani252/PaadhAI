import logging
from functools import lru_cache
from typing import Optional
import jwt
from jwt import PyJWKClient
from fastapi import Header, HTTPException, status
from app.config import settings

logger = logging.getLogger("paadhai-auth")


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url)


def verify_clerk_jwt(token: str) -> str:
    """
    Verifies a Clerk Bearer JWT (signature + expiration + subject).
    Uses CLERK_JWT_KEY (PEM public key) or CLERK_JWKS_URL.
    """
    if not token or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authorization token",
        )

    jwt_key = settings.CLERK_JWT_KEY.replace("\\n", "\n").strip() if settings.CLERK_JWT_KEY else ""
    jwks_url = settings.CLERK_JWKS_URL.strip() if settings.CLERK_JWKS_URL else ""

    try:
        if jwt_key:
            signing_key = jwt_key
            algorithms = ["RS256"]
        elif jwks_url:
            signing_key = _get_jwk_client(jwks_url).get_signing_key_from_jwt(token).key
            algorithms = ["RS256"]
        else:
            logger.error("JWT verification attempted but neither CLERK_JWT_KEY nor CLERK_JWKS_URL is configured.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication verification is not configured.",
            )

        claims = jwt.decode(
            token,
            signing_key,
            algorithms=algorithms,
            options={
                "require": ["exp", "sub"],
                "verify_signature": True,
                "verify_exp": True,
            },
        )
        user_id = claims.get("sub") or claims.get("user_id")
        if not user_id or not str(user_id).strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authorization token: missing subject",
            )
        return str(user_id).strip()
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization token has expired",
        )
    except jwt.PyJWTError as exc:
        logger.warning("JWT verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authorization token",
        )


def get_authenticated_user_id(
    authorization: Optional[str] = Header(None),
    x_user_id: Optional[str] = Header(None),
) -> str:
    """
    Extract authenticated user ID from Authorization: Bearer <jwt>,
    or X-User-Id header when ALLOW_DEV_USER_HEADER is enabled.
    """
    if authorization is not None:
        if not authorization.startswith("Bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authorization header format",
            )
        token = authorization[7:].strip()
        return verify_clerk_jwt(token)

    if settings.ALLOW_DEV_USER_HEADER and x_user_id and x_user_id.strip():
        return x_user_id.strip()

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Please provide a valid Bearer token.",
    )
