from typing import Optional
from fastapi import HTTPException, status
from app.config import settings
from app.database import get_db_pool


async def check_rate_limit(
    user_id: str,
    scope: str = "tutor",
    limit: Optional[int] = None,
    window_seconds: int = 3600,
) -> int:
    """
    Atomically increments and checks the per-user, per-scope rate limit in Postgres.
    Safe across restarts and multiple worker processes via INSERT ... ON CONFLICT DO UPDATE.
    Returns the updated request count for the current window.
    """
    effective_limit = limit if limit is not None else (
        settings.TUTOR_RATE_LIMIT_PER_HOUR if scope == "tutor" else settings.LLM_RATE_LIMIT_PER_HOUR
    )

    pool = await get_db_pool()
    async with pool.acquire() as conn:
        count = await conn.fetchval(
            """
            INSERT INTO rate_limits (scope, user_id, window_start, request_count)
            VALUES (
                $1,
                $2,
                to_timestamp(floor(extract(epoch from now()) / $3) * $3),
                1
            )
            ON CONFLICT (scope, user_id, window_start)
            DO UPDATE SET request_count = rate_limits.request_count + 1
            RETURNING request_count
            """,
            scope,
            user_id,
            float(window_seconds),
        )

    if int(count) > effective_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded: You have reached the maximum of {effective_limit} requests per hour for {scope}.",
        )

    return int(count)


async def check_tutor_rate_limit(user_id: str) -> int:
    """Enforces per-user rate limiting on tutor requests within a 1-hour rolling bucket."""
    return await check_rate_limit(
        user_id=user_id,
        scope="tutor",
        limit=settings.TUTOR_RATE_LIMIT_PER_HOUR,
    )


async def reset_rate_limit(user_id: Optional[str] = None, scope: Optional[str] = None) -> None:
    """Clear rate limit rows in Postgres (intended for tests)."""
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        if user_id is None and scope is None:
            await conn.execute("DELETE FROM rate_limits")
        elif user_id is not None and scope is not None:
            await conn.execute(
                "DELETE FROM rate_limits WHERE user_id = $1 AND scope = $2",
                user_id,
                scope,
            )
        elif user_id is not None:
            await conn.execute("DELETE FROM rate_limits WHERE user_id = $1", user_id)
        else:
            await conn.execute("DELETE FROM rate_limits WHERE scope = $1", scope)
