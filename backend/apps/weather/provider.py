"""Preflight all uncached locations and retry reservations before weather I/O."""

import os
import time
from dataclasses import dataclass
from datetime import datetime

from apps.geo.geometry import Coord
from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
)
from apps.weather.forecast import Forecast, normalize_batch
from apps.weather.http import WeatherHTTP
from config.weather_cache import WeatherCache


class WeatherBudgetExceeded(ValueError):
    pass


@dataclass(frozen=True)
class WeatherBudget:
    chunk_size: int
    max_attempts: int
    max_billable_units: int
    deadline_s: int

    def __post_init__(self):
        if (
            any(
                type(v) is not int or v <= 0
                for v in (
                    self.chunk_size,
                    self.max_attempts,
                    self.max_billable_units,
                    self.deadline_s,
                )
            )
            or self.chunk_size > 50
        ):
            raise ValueError(
                "Positive weather bounds and at most 50 locations per chunk are required."
            )


class OpenMeteo:
    def __init__(self, transport: WeatherHTTP, budget: WeatherBudget):
        self.transport, self.budget = transport, budget
        self.cache = (
            WeatherCache() if os.environ.get("WEATHER_CACHE_ENABLED") == "1" else None
        )

    def get_hourly(
        self, points: tuple[Coord, ...], start: datetime, end: datetime, deadline: float
    ) -> dict[Coord, Forecast]:
        def check() -> None:
            if time.monotonic() >= deadline:
                raise ProviderTimeout()

        all_points = tuple(dict.fromkeys(points))
        if len(all_points) > 1000:
            raise WeatherBudgetExceeded()
        result = {}
        if self.cache and time.monotonic() < deadline:
            for point in all_points:
                cached = self.cache.get(point, start, end)
                if cached is not None:
                    result[point] = cached
        unique = tuple(point for point in all_points if point not in result)
        chunks = tuple(
            unique[i : i + self.budget.chunk_size]
            for i in range(0, len(unique), self.budget.chunk_size)
        )
        # Conservative reservation: one unit per location per UTC day per attempt.
        # Four variables are below the provider's ten-variable base request size.
        days = max(1, (end.date() - start.date()).days + 1)
        if (
            len(chunks) * 2 > self.budget.max_attempts
            or len(unique) * days * 2 > self.budget.max_billable_units
        ):
            raise WeatherBudgetExceeded("Choose a larger interval or shorter trip.")
        quota_exhausted = False
        for chunk in chunks:
            params = (
                ("latitude", ",".join(str(p[1]) for p in chunk)),
                ("longitude", ",".join(str(p[0]) for p in chunk)),
                ("hourly", "wind_speed_10m,rain,showers,snowfall"),
                ("wind_speed_unit", "mph"),
                ("precipitation_unit", "inch"),
                ("timezone", "UTC"),
                ("start_hour", start.strftime("%Y-%m-%dT%H:%M")),
                ("end_hour", end.strftime("%Y-%m-%dT%H:%M")),
            )
            failure = "QUOTA_EXHAUSTED" if quota_exhausted else "PROVIDER_ERROR"
            if not quota_exhausted:
                for attempt in range(2):
                    if time.monotonic() >= deadline:
                        break
                    try:
                        payload = self.transport.get(params, deadline)
                        normalized = normalize_batch(payload, chunk, check=check)
                        check()
                        result.update(normalized)
                        if self.cache:
                            for point, forecast in normalized.items():
                                self.cache.set(point, start, end, forecast)
                        break
                    except ProviderQuotaExhausted:
                        quota_exhausted, failure = True, "QUOTA_EXHAUSTED"
                        break
                    except ProviderBadResponse:
                        break
                    except (ProviderTimeout, ProviderUnavailable):
                        if attempt == 1:
                            break
            for point in chunk:
                if point not in result:
                    result[point] = Forecast({}, failure)
        return result
