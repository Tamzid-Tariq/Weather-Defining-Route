"""Small backend-only .env reader; explicit environment always takes precedence."""

import os
from pathlib import Path

ALLOWED_NAMES = frozenset(
    {
        "TOMTOM_API_KEY",
        "LOCAL_LIVE_APPROVED",
        "PROVIDER_MODE",
        "LIVE_GATES_APPROVED",
        "DJANGO_SECRET_KEY",
        "DJANGO_ALLOWED_HOSTS",
        "WEATHER_CHUNK_SIZE",
        "WEATHER_MAX_HTTP_ATTEMPTS",
        "WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS",
        "ANALYSIS_DEADLINE_S",
        "WEATHER_CACHE_ENABLED",
        "TOMTOM_ROUTING_DAILY_LIMIT",
        "TOMTOM_SEARCH_DAILY_LIMIT",
        "WEATHER_DAILY_UNIT_LIMIT",
    }
)


def load_environment(path: Path | None = None) -> None:
    """No interpolation, shell evaluation, frontend variables or secret logging."""
    if (
        os.environ.get("DJANGO_SETTINGS_MODULE") == "config.settings_test"
        or os.environ.get("VERCEL") == "1"
    ):
        return
    file = path if path is not None else Path(__file__).resolve().parents[1] / ".env"
    if not file.exists():
        return
    if file.is_symlink() or file.stat().st_size > 16_384:
        raise ValueError("Invalid backend environment file.")
    entries = {}
    for line in file.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        name, separator, value = line.partition("=")
        name, value = name.strip(), value.strip()
        if not separator or name not in ALLOWED_NAMES or name in entries:
            raise ValueError("Unsupported or duplicate backend environment setting.")
        if value.startswith(("'", '"')):
            if len(value) < 2 or value[-1] != value[0]:
                raise ValueError("Invalid quoted backend environment setting.")
            value = value[1:-1]
        entries[name] = value
    for name, value in entries.items():
        os.environ.setdefault(name, value)
