import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()
backend_env = Path(__file__).resolve().parent.parent / ".env"
if backend_env.exists():
    load_dotenv(backend_env)


def _parse_cors_origins(raw: str) -> list[str]:
    cleaned = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return cleaned or ["*"]


def _parse_model_list(raw: str, primary: str) -> list[str]:
    items = [m.strip() for m in raw.split(",") if m.strip()]
    ordered = [primary, *items] if primary else items
    seen: set[str] = set()
    result: list[str] = []
    for m in ordered:
        if m not in seen:
            seen.add(m)
            result.append(m)
    return result


# Verified against official Gemini API model docs (ai.google.dev/gemini-api/docs/models):
# - gemini-3.8-flash: latest flagship Flash model
# - gemini-3.5-flash: balanced production Flash model
# - gemini-3.5-flash-lite: lightweight low-latency Flash model
# - gemini-flash-latest: rolling alias for latest Flash release
DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
DEFAULT_GEMINI_FALLBACK_MODELS = "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-flash-latest"


class Settings:
    APP_ENV: str = os.getenv("APP_ENV", "development")
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    CORS_ORIGINS: list[str] = _parse_cors_origins(os.getenv("CORS_ORIGINS", "*"))
    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "gemini")
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    GEMINI_FALLBACK_MODELS: list[str] = _parse_model_list(
        os.getenv("GEMINI_FALLBACK_MODELS", DEFAULT_GEMINI_FALLBACK_MODELS),
        GEMINI_MODEL,
    )
    GEMINI_MAX_RETRIES: int = int(os.getenv("GEMINI_MAX_RETRIES", "2"))
    GEMINI_RETRY_BASE_SECONDS: float = float(os.getenv("GEMINI_RETRY_BASE_SECONDS", "0.75"))
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    TUTOR_RATE_LIMIT_PER_HOUR: int = int(os.getenv("TUTOR_RATE_LIMIT_PER_HOUR", "30"))
    LLM_RATE_LIMIT_PER_HOUR: int = int(os.getenv("LLM_RATE_LIMIT_PER_HOUR", "60"))
    MAX_INGEST_FILE_SIZE_BYTES: int = int(os.getenv("MAX_INGEST_FILE_SIZE_BYTES", str(10 * 1024 * 1024)))
    RAG_COSINE_DISTANCE_CUTOFF: float = float(os.getenv("RAG_COSINE_DISTANCE_CUTOFF", "0.55"))
    CLERK_JWT_KEY: str = os.getenv("CLERK_JWT_KEY", "")
    CLERK_JWKS_URL: str = os.getenv("CLERK_JWKS_URL", "")
    ALLOW_DEV_USER_HEADER: bool = (
        os.getenv("ALLOW_DEV_USER_HEADER", "true" if APP_ENV == "development" else "false").lower() == "true"
    )
    SENTRY_DSN: str = os.getenv("SENTRY_DSN", "")
    SENTRY_ENVIRONMENT: str = os.getenv("SENTRY_ENVIRONMENT", "") or APP_ENV
    SENTRY_TRACES_SAMPLE_RATE: float = float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.1"))


settings = Settings()
