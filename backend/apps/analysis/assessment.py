"""The explicit incremental weather-assessment use case; no corridor heatmap yet."""

import os
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from apps.analysis.deadline import AnalysisDeadline
from apps.risk.rules import RULES_VERSION, classify_checkpoint
from apps.risk.summary import RankedRoute, rank_routes, summarize_route
from apps.routing.tomtom import ProviderNotConfigured
from apps.weather.forecast import Forecast, align_weather, required_window
from apps.weather.http import WeatherHTTP
from apps.weather.provider import OpenMeteo, WeatherBudget
from config.local_live import local_live_enabled


def live_budget() -> WeatherBudget:
    gates = set(os.environ.get("LIVE_GATES_APPROVED", "").replace(",", " ").split())
    local = local_live_enabled()
    if not local and not {"FT-1", "FT-2", "FT-3", "FT-5"} <= gates:
        raise ProviderNotConfigured()
    try:
        budget = WeatherBudget(
            *(
                int(os.environ[name])
                for name in (
                    "WEATHER_CHUNK_SIZE",
                    "WEATHER_MAX_HTTP_ATTEMPTS",
                    "WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS",
                    "ANALYSIS_DEADLINE_S",
                )
            )
        )
        if local and (
            budget.chunk_size > 50
            or budget.max_attempts > 12
            or budget.max_billable_units > 1000
            or budget.deadline_s > 30
        ):
            raise ValueError("Local weather limits exceed the owner's approved bounds.")
        return budget
    except (KeyError, ValueError):
        raise ProviderNotConfigured() from None


class SampleWeather:
    """Explicitly fictional values, stable by requested point order and UTC hour."""

    def get_hourly(self, points, start, end, deadline):
        result = {}
        for index, point in enumerate(dict.fromkeys(points)):
            hours = {}
            stamp = start
            while stamp <= end:
                wind = (12, 28, 38, 48, 18)[(index + stamp.hour) % 5]
                hours[stamp] = (
                    {"wind_mph": wind, "rain_in_hr": 0.02, "snow_in_hr": 0},
                    dict.fromkeys(("wind", "rain", "snow")),
                )
                stamp += timedelta(hours=1)
            result[point] = Forecast(hours)
        return result


def assess_preview(
    preview: dict, trip: dict, now: datetime, started: float, canonical_offsets: dict
) -> dict:
    budget = (
        live_budget()
        if preview["provider_mode"] == "live"
        else WeatherBudget(50, 40, 10000, 30)
    )
    weather = (
        OpenMeteo(WeatherHTTP(), budget)
        if preview["provider_mode"] == "live"
        else SampleWeather()
    )
    routes = preview["routes"]
    start, end = required_window(
        trip["departure_time"],
        tuple(datetime.fromisoformat(r["arrival_time"]) for r in routes),
    )
    # Request only the provider's advertised available 16-day horizon.
    end = min(
        end,
        now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        + timedelta(days=16, hours=-1),
    )
    points = tuple(tuple(p["coordinates"]) for r in routes for p in r["checkpoints"])
    forecasts = (
        weather.get_hourly(
            points,
            start,
            end,
            AnalysisDeadline(started + budget.deadline_s).network_end,
        )
        if points
        else {}
    )
    return apply_assessment(
        preview,
        trip,
        canonical_offsets,
        forecasts,
        check=AnalysisDeadline(started + budget.deadline_s).check,
    )


def apply_assessment(
    preview: dict,
    trip: dict,
    canonical_offsets: dict,
    forecasts: dict,
    *,
    check: Callable[[], None] = lambda: None,
) -> dict:
    """The shared ETA classification/ranking stage; grid data never enters it."""
    routes = preview["routes"]
    ranked = []
    for route in routes:
        check()
        risks = []
        for checkpoint in route["checkpoints"]:
            check()
            forecast = forecasts[tuple(checkpoint["coordinates"])]
            aligned = align_weather(
                forecast, datetime.fromisoformat(checkpoint["eta"]), exact=True
            )
            risk = classify_checkpoint(aligned["weather"], trip["load_weight_lb"])
            # Classification uses exact normalized values; JSON remains numeric.
            aligned["weather"] = {
                key: float(value) if value is not None else None
                for key, value in aligned["weather"].items()
            }
            risks.append(risk)
            checkpoint.update(aligned)
            checkpoint["risk"] = risk.as_dict()
        offsets = canonical_offsets[route["id"]]
        summary = summarize_route(offsets, tuple(risks))
        item = RankedRoute(
            route["id"],
            route["provider_index"],
            route["duration_seconds"],
            summary,
            tuple(risks),
        )
        ranked.append(item)
        route["summary"] = summary.as_dict()
        route["ineligibility_reasons"] = item.reasons()
        route["eligible"] = not item.reasons()
        for zone, risk in zip(route["zones"], risks, strict=True):
            zone["risk_level"] = risk.level.value
    recommendation, ranks = rank_routes(tuple(ranked))
    for route in routes:
        route["rank"] = ranks.get(route["id"])
    statuses = [p["risk"]["data_status"] for r in routes for p in r["checkpoints"]]
    if statuses and any(s != "ok" for s in statuses):
        preview["warnings"].append(
            "WEATHER_UNAVAILABLE"
            if all(s == "missing" for s in statuses)
            else "WEATHER_PARTIAL"
        )
    if any(f.failure == "QUOTA_EXHAUSTED" for f in forecasts.values()):
        preview["warnings"].append("WEATHER_QUOTA_EXHAUSTED")
    preview.update(
        assessment="performed",
        recommendation=recommendation,
        rules_version=RULES_VERSION,
    )
    return preview
