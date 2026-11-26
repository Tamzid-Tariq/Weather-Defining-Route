from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from apps.geo.geometry import Coord
from apps.risk.rules import valid
from apps.routing.tomtom import ProviderBadResponse

VARIABLES = ("wind_mph", "rain_in_hr", "snow_in_hr")


@dataclass(frozen=True)
class Forecast:
    hours: dict[datetime, tuple[dict, dict]]
    failure: str | None = None


def convert(value: object, unit: str, variable: str) -> float | None:
    if not valid(value):
        return None
    divisors = {
        "wind": {"mp/h": "1", "mph": "1", "km/h": "1.609344", "m/s": "0.44704"},
        "rain": {"inch": "1", "in": "1", "mm": "25.4"},
        "snow": {"inch": "1", "in": "1", "cm": "2.54", "mm": "25.4"},
    }
    divisor = divisors[variable].get(unit) if isinstance(unit, str) else None
    result = float(Decimal(str(value)) / Decimal(divisor)) if divisor else None
    return result if valid(result) else None


def normalize_forecast(payload: object) -> Forecast:
    try:
        if not isinstance(payload, dict) or payload.get("utc_offset_seconds") != 0:
            raise ProviderBadResponse()
        hourly, units = payload["hourly"], payload["hourly_units"]
        if not isinstance(hourly, dict):
            raise ProviderBadResponse()
        times = hourly["time"]
        if (
            not isinstance(times, list)
            or not times
            or len(times) > 400
            or not isinstance(units, dict)
        ):
            raise ProviderBadResponse()
        hours = {}
        previous = None
        for index, time in enumerate(times):
            stamp = datetime.fromisoformat(time)
            stamp = (
                stamp.replace(tzinfo=UTC)
                if stamp.utcoffset() is None
                else stamp.astimezone(UTC)
            )
            if (
                stamp.minute
                or stamp.second
                or stamp.microsecond
                or (previous and stamp <= previous)
            ):
                raise ProviderBadResponse()
            previous = stamp
            values = {}
            for name, hazard in (
                ("wind_speed_10m", "wind"),
                ("rain", "rain"),
                ("showers", "rain"),
                ("snowfall", "snow"),
            ):
                series = hourly.get(name)
                raw = (
                    series[index]
                    if isinstance(series, list) and index < len(series)
                    else None
                )
                value = convert(raw, units.get(name, ""), hazard)
                reason = (
                    None
                    if value is not None
                    else ("NOT_RETURNED" if raw is None else "INVALID_VALUE")
                )
                values[name] = value, reason
            wind, wind_reason = values["wind_speed_10m"]
            rain, rain_reason = values["rain"]
            showers, showers_reason = values["showers"]
            snow, snow_reason = values["snowfall"]
            total_rain = (
                float(Decimal(str(rain)) + Decimal(str(showers)))
                if rain is not None and showers is not None
                else None
            )
            hours[stamp] = (
                {
                    "wind_mph": wind,
                    "rain_in_hr": total_rain if valid(total_rain) else None,
                    "snow_in_hr": snow,
                },
                {
                    "wind": wind_reason,
                    "rain": rain_reason or showers_reason,
                    "snow": snow_reason,
                },
            )
        return Forecast(hours)
    except (KeyError, TypeError, ValueError, OverflowError):
        raise ProviderBadResponse("Unusable forecast response.") from None


def required_window(
    departure: datetime, arrivals: tuple[datetime, ...]
) -> tuple[datetime, datetime]:
    start = departure.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
    latest = max((departure + timedelta(hours=48), *arrivals)).astimezone(UTC)
    return start, latest.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)


def align_weather(forecast: Forecast, eta: datetime) -> dict:
    eta = eta.astimezone(UTC)
    hour = eta.replace(minute=0, second=0, microsecond=0)
    targets = {
        "wind": hour
        + (timedelta(hours=1) if eta - hour >= timedelta(minutes=30) else timedelta()),
        "rain": hour + timedelta(hours=1),
        "snow": hour + timedelta(hours=1),
    }
    weather, timestamps, reasons = {}, {}, {}
    for hazard, field in zip(targets, VARIABLES, strict=True):
        target = targets[hazard]
        sample = forecast.hours.get(target)
        value = sample[0][field] if sample else None
        weather[field] = value
        timestamps[hazard] = (
            target.isoformat().replace("+00:00", "Z") if value is not None else None
        )
        reasons[hazard] = (
            sample[1][hazard]
            if sample
            else (
                forecast.failure
                or (
                    "BEYOND_FORECAST_HORIZON"
                    if forecast.hours
                    and (target < min(forecast.hours) or target > max(forecast.hours))
                    else "NOT_RETURNED"
                )
            )
        )
    return {
        "weather": weather,
        "weather_timestamps": timestamps,
        "missing_reasons": reasons,
    }


def normalize_batch(
    payload: object, points: tuple[Coord, ...]
) -> dict[Coord, Forecast]:
    entries = payload if isinstance(payload, list) else [payload]
    if len(entries) != len(points):
        raise ProviderBadResponse("Forecast location count does not match the request.")
    return {
        point: normalize_forecast(entry)
        for point, entry in zip(points, entries, strict=True)
    }
