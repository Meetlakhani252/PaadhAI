import asyncpg
import ssl
import logging
from contextlib import asynccontextmanager
from typing import Optional, Tuple, AsyncIterator
from urllib.parse import urlparse, parse_qs, urlencode, urlunparse
from app.config import settings

logger = logging.getLogger("paadhai-database")

_pool: Optional[asyncpg.Pool] = None

def get_clean_dsn(dsn: str) -> Tuple[str, Optional[ssl.SSLContext]]:
    """Normalize DSN and extract SSL context for asyncpg compatibility with Neon."""
    if dsn.startswith("postgres://"):
        dsn = dsn.replace("postgres://", "postgresql://", 1)
    
    parsed = urlparse(dsn)
    qs = parse_qs(parsed.query)
    
    ssl_context = None
    if "sslmode" in qs or "neon.tech" in (parsed.hostname or ""):
        qs.pop("sslmode", None)
        ssl_context = ssl.create_default_context()
        ssl_context.check_hostname = False
        ssl_context.verify_mode = ssl.CERT_NONE
    
    clean_query = urlencode(qs, doseq=True)
    clean_parsed = parsed._replace(query=clean_query)
    return urlunparse(clean_parsed), ssl_context

async def get_db_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        if not settings.DATABASE_URL:
            raise ValueError("DATABASE_URL is not set.")
        clean_dsn, ssl_ctx = get_clean_dsn(settings.DATABASE_URL)
        _pool = await asyncpg.create_pool(
            dsn=clean_dsn,
            ssl=ssl_ctx,
            min_size=1,
            max_size=10,
            statement_cache_size=0
        )
    return _pool

@asynccontextmanager
async def get_user_db_connection(user_id: str) -> AsyncIterator[asyncpg.Connection]:
    """Acquire a pooled connection inside a transaction with app.user_id set for RLS."""
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("SELECT set_config('app.user_id', $1, true)", user_id or "")
            yield conn

async def close_db_pool():
    global _pool
    if _pool:
        await _pool.close()
        _pool = None
