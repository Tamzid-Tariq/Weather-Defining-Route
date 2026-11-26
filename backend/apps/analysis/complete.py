"""Full analysis contract with ETA-first reservation and independent area snapshots."""

import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from apps.analysis.assessment import SampleWeather, apply_assessment, live_budget
from apps.analysis.deadline import AnalysisDeadline
from apps.analysis.preview import preview_trip, timestamp
from apps.geo.corridor import UnsupportedGeometry, build_corridor
from apps.risk.rules import classify_checkpoint
from apps.routing.http import routing_deadline
from apps.routing.tomtom import ProviderNotConfigured, RoutingProvider
from apps.weather.forecast import Forecast, align_weather, required_window
from apps.weather.http import WeatherHTTP
from apps.weather.provider import OpenMeteo, WeatherBudget, WeatherBudgetExceeded
from config.local_live import local_live_enabled

WARNING_MESSAGES = {
    "NO_ROUTES": "No routes were returned for this trip.",
    "FEWER_ROUTES_THAN_REQUESTED": "Fewer than three alternatives are available.",
    "GEOMETRY_DISTANCE_MISMATCH": "Geometry length differs from provider distance; checkpoint positions are scaled.",
    "ETA_APPROXIMATED": "Arrival times are approximated from route distance.",
    "WEATHER_PARTIAL": "Some checkpoint or corridor weather is missing. No data is shown explicitly.",
    "WEATHER_UNAVAILABLE": "Weather could not be loaded for the affected analysis data.",
    "WEATHER_QUOTA_EXHAUSTED": "The free weather quota is used up for now. Try again later.",
}


def warning(code: str, route_id: str | None = None) -> dict:
    return {"code": code, "message": WARNING_MESSAGES[code], "route_id": route_id}


def reservation(
    points: tuple, start: datetime, end: datetime, chunk_size: int
) -> tuple[int, int]:
    count = len(set(points))
    days = max(1, (end.date() - start.date()).days + 1)
    return 2 * ((count + chunk_size - 1) // chunk_size), count * days * 2


def complete_analysis(
    trip: dict, routing: RoutingProvider, mode: str, now: datetime, started: float
) -> dict:
    if (
        mode == "live"
        and not local_live_enabled()
        and "FT-4"
        not in set(os.environ.get("LIVE_GATES_APPROVED", "").replace(",", " ").split())
    ):
        raise ProviderNotConfigured()
    budget = live_budget() if mode == "live" else WeatherBudget(50, 52, 40000, 30)
    limit = AnalysisDeadline(started + budget.deadline_s)
    limit.check_routing()
    offsets = {}
    with routing_deadline(limit.network_end):
        preview = preview_trip(trip, routing, mode, offsets, check=limit.check_routing)
    routes = preview["routes"]
    grid = (
        build_corridor(
            tuple(
                tuple(tuple(point) for point in route["geometry"]["coordinates"])
                for route in routes
            ),
            check=limit.check,
        )
        if routes
        else None
    )
    start, end = required_window(
        trip["departure_time"],
        tuple(datetime.fromisoformat(route["arrival_time"]) for route in routes),
    )
    end = min(
        end,
        now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
        + timedelta(days=16, hours=-1),
    )
    eta_points = tuple(
        dict.fromkeys(
            tuple(point["coordinates"])
            for route in routes
            for point in route["checkpoints"]
        )
    )
    eta_attempts, eta_units = reservation(eta_points, start, end, budget.chunk_size)
    if eta_attempts > budget.max_attempts or eta_units > budget.max_billable_units:
        raise WeatherBudgetExceeded()
    weather = OpenMeteo(WeatherHTTP(), budget) if mode == "live" else SampleWeather()
    deadline = limit.network_end
    forecasts = (
        weather.get_hourly(eta_points, start, end, deadline) if eta_points else {}
    )
    preview = apply_assessment(preview, trip, offsets, forecasts, check=limit.check)
    heatmap = None
    if grid is not None:
        remaining_attempts = budget.max_attempts - eta_attempts
        remaining_units = budget.max_billable_units - eta_units
        days = max(1, (end.date() - start.date()).days + 1)
        capacity = min(
            200,
            remaining_units // (2 * days),
            (remaining_attempts // 2) * budget.chunk_size,
        )
        if 0 < capacity < len(grid.cells):
            try:
                grid = build_corridor(
                    tuple(
                        tuple(tuple(p) for p in route["geometry"]["coordinates"])
                        for route in routes
                    ),
                    max_cells=capacity,
                    check=limit.check,
                )
            except UnsupportedGeometry:
                # A budget must never force an invalid giant date-line/polar polygon.
                capacity = 0
        grid_points = tuple(
            dict.fromkeys(
                cell.center for cell in grid.cells if cell.center not in forecasts
            )
        )
        attempts, units = reservation(grid_points, start, end, budget.chunk_size)
        quota = any(
            forecast.failure == "QUOTA_EXHAUSTED" for forecast in forecasts.values()
        )
        if (
            grid_points
            and not quota
            and capacity
            and attempts <= remaining_attempts
            and units <= remaining_units
        ):
            grid_weather = (
                OpenMeteo(
                    WeatherHTTP(),
                    WeatherBudget(
                        budget.chunk_size,
                        remaining_attempts,
                        remaining_units,
                        budget.deadline_s,
                    ),
                )
                if mode == "live"
                else weather
            )
            forecasts.update(grid_weather.get_hourly(grid_points, start, end, deadline))
        fallback = Forecast({}, "QUOTA_EXHAUSTED" if quota else "PROVIDER_ERROR")
        risk_grid = []
        partial = False
        for hour in range(49):
            limit.check()
            row = []
            for cell in grid.cells:
                forecast = forecasts.get(cell.center, fallback)
                aligned = align_weather(
                    forecast, trip["departure_time"] + timedelta(hours=hour), exact=True
                )
                risk = classify_checkpoint(aligned["weather"], trip["load_weight_lb"])
                row.append(risk.level.value)
                partial |= risk.data_status != "ok"
            risk_grid.append(row)
        if partial and "WEATHER_PARTIAL" not in preview["warnings"]:
            preview["warnings"].append("WEATHER_PARTIAL")
        if (
            any(f.failure == "QUOTA_EXHAUSTED" for f in forecasts.values())
            and "WEATHER_QUOTA_EXHAUSTED" not in preview["warnings"]
        ):
            preview["warnings"].append("WEATHER_QUOTA_EXHAUSTED")
        heatmap = {
            "reference_time": timestamp(trip["departure_time"]),
            "offset_hours": list(range(49)),
            "buffer_miles": grid.buffer_miles,
            "cell_width_miles": grid.cell_width_miles,
            "cells": [cell.as_dict() for cell in grid.cells],
            "risk_grid": risk_grid,
        }
    for route in routes:
        route["warnings"] = [warning(code, route["id"]) for code in route["warnings"]]
    limit.check()
    return {
        "analysis_id": uuid4().hex,
        "generated_at": timestamp(now),
        "rules_version": preview["rules_version"],
        "provider_mode": mode,
        "routes": routes,
        "recommendation": preview["recommendation"],
        "heatmap": heatmap,
        "warnings": [warning(code) for code in preview["warnings"]],
    }
