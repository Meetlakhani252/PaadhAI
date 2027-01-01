import logging
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.config import settings
from app.database import close_db_pool, get_db_pool
from app.routers import doubt_solver, paper_analyzer, tutor

try:
    import sentry_sdk
    from sentry_sdk.integrations.asyncpg import AsyncPGIntegration
    from sentry_sdk.integrations.fastapi import FastApiIntegration
except ImportError:  # pragma: no cover - optional in bare test environments
    sentry_sdk = None

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("paadhai-backend")

if settings.SENTRY_DSN and sentry_sdk is not None:
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.SENTRY_ENVIRONMENT,
        traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
        send_default_pii=False,
        integrations=[
            FastApiIntegration(),
            AsyncPGIntegration(),
        ],
    )
    logger.info("Sentry initialized for environment=%s", settings.SENTRY_ENVIRONMENT)

app = FastAPI(
    title="PaadhAI API",
    description="Backend API for AI doubt resolution and past paper analysis",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global error on {request.method} {request.url.path}: {exc}", exc_info=True)
    if settings.SENTRY_DSN and sentry_sdk is not None:
        sentry_sdk.capture_exception(exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal server error occurred. Please try again later."}
    )


@app.get("/health/live")
async def liveness_check():
    return {
        "status": "alive",
        "service": "paadhai-api",
        "version": "1.0.0",
        "environment": settings.APP_ENV,
    }


@app.get("/health")
async def health_check():
    db_status = "ok"
    http_status = status.HTTP_200_OK
    try:
        pool = await get_db_pool()
        async with pool.acquire() as conn:
            await conn.fetchval("SELECT 1")
    except Exception as exc:
        logger.warning("Health check database probe failed: %s", exc)
        db_status = "error"
        http_status = status.HTTP_503_SERVICE_UNAVAILABLE

    payload = {
        "status": "healthy" if db_status == "ok" else "degraded",
        "service": "paadhai-api",
        "version": "1.0.0",
        "environment": settings.APP_ENV,
        "checks": {
            "database": db_status,
        },
    }
    return JSONResponse(status_code=http_status, content=payload)


app.include_router(doubt_solver.router, prefix="/doubts", tags=["Doubts"])
app.include_router(paper_analyzer.router, prefix="/papers", tags=["Papers"])
app.include_router(tutor.router, prefix="/tutor", tags=["Tutor"])


@app.on_event("shutdown")
async def shutdown_event():
    await close_db_pool()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
