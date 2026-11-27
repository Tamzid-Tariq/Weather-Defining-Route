"""Atomic process-local daily reservations; never a global billing guarantee."""

import os
from datetime import UTC, datetime, timedelta
from threading import RLock

from django.core.cache import caches

from apps.routing.tomtom import ProviderNotConfigured, ProviderQuotaExhausted

_lock = RLock()


def configured_limit(name: str, default: int) -> int:
    try:
        value = int(os.environ.get(name, str(default)))
        if not 0 < value <= default:
            raise ValueError()
        return value
    except ValueError:
        raise ProviderNotConfigured("Invalid daily provider limit.") from None


def reserve_daily(
    provider: str, units: int, maximum: int, *, now: datetime | None = None
) -> None:
    if type(units) is not int or units <= 0 or maximum <= 0:
        raise ValueError("Positive provider reservation required.")
    now = (now or datetime.now(UTC)).astimezone(UTC)
    midnight = (now + timedelta(days=1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    seconds = max(1, int((midnight - now).total_seconds()))
    key = f"daily:{provider}:{now.date().isoformat()}"
    store = caches["provider_limits"]
    with _lock:
        used = store.get(key, 0)
        if used + units > maximum:
            raise ProviderQuotaExhausted(retry_after=seconds)
        store.set(key, used + units, timeout=seconds + 1)
