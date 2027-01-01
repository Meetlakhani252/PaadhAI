import os
from typing import Dict

# Default feature flag states. Override via environment variables prefixed with `FF_`,
# e.g. `FF_AI_TUTOR_STREAMING=false`.
FEATURE_FLAGS: Dict[str, bool] = {
    "ai_tutor_streaming": True,
    "paper_ocr_fallback": True,
    "debug_health_details": False,
}

_TRUTHY = {"1", "true", "yes", "on"}
_FALSY = {"0", "false", "no", "off"}


def is_feature_enabled(flag_name: str, default: bool = False) -> bool:
    """Evaluate a feature flag from `FF_<FLAG_NAME>` env var or registered defaults."""
    env_key = f"FF_{flag_name.upper()}"
    raw = os.getenv(env_key)
    if raw is not None:
        normalized = raw.strip().lower()
        if normalized in _TRUTHY:
            return True
        if normalized in _FALSY:
            return False
    return FEATURE_FLAGS.get(flag_name, default)


def get_all_feature_flags() -> Dict[str, bool]:
    """Return all registered feature flags with their resolved boolean values."""
    return {name: is_feature_enabled(name, default) for name, default in FEATURE_FLAGS.items()}
