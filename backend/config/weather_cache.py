"""Only normalized Open-Meteo forecasts; exact coordinates and UTC windows."""

import hashlib
from datetime import UTC, datetime

from django.core.cache import caches

from apps.geo.geometry import Coord
from apps.weather.forecast import Forecast

# All request options that affect weather values; version on normalization changes.
OPTIONS = (
    "open-meteo-v1:wind_speed_10m,rain,showers,snowfall:mph:inch:UTC:default-model"
)


def key(point: Coord, start: datetime, end: datetime) -> str:
    identity = (
        OPTIONS,
        point,
        start.astimezone(UTC).isoformat(),
        end.astimezone(UTC).isoformat(),
    )
    return hashlib.sha256(repr(identity).encode()).hexdigest()


class WeatherCache:
    def get(self, point: Coord, start: datetime, end: datetime) -> Forecast | None:
        return caches["weather"].get(key(point, start, end))

    def set(
        self, point: Coord, start: datetime, end: datetime, forecast: Forecast
    ) -> None:
        if forecast.failure is None:
            caches["weather"].set(key(point, start, end), forecast, timeout=1800)
