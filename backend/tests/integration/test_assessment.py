from datetime import UTC, datetime

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.analysis.providers import SAMPLE_PLACES
from apps.api.preview import RoutePreviewView
from apps.weather.forecast import Forecast
from apps.weather.provider import WeatherBudgetExceeded

NOW = datetime(2026, 11, 26, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Chicago", "coordinates": list(SAMPLE_PLACES[0].coordinates)},
    "destination": {
        "label": "Detroit",
        "coordinates": list(SAMPLE_PLACES[1].coordinates),
    },
    "departure_time": "2026-11-26T12:00:00Z",
    "load_weight_lb": 0,
    "checkpoint_interval_miles": 25,
}


@pytest.fixture(autouse=True)
def setup(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.setattr(RoutePreviewView, "now", staticmethod(lambda: NOW))
    cache.clear()


def test_assessment_has_summaries_zones_and_backend_recommendation():
    response = APIClient().post(
        "/api/v1/route-previews?assessment=weather", TRIP, format="json"
    )
    assert response.status_code == 200
    data = response.json()
    assert data["assessment"] == "performed" and data["rules_version"] == "1.0.0"
    assert data["recommendation"]["status"] == "recommended"
    recommended = data["recommendation"]["route_id"]
    for route in data["routes"]:
        assert sum(route["summary"]["risk_miles"].values()) == pytest.approx(
            route["distance_miles"], abs=1e-6
        )
        assert route["eligible"] is True
        assert all(p["risk"]["data_status"] == "ok" for p in route["checkpoints"])
        assert [z["risk_level"] for z in route["zones"]] == [
            p["risk"]["level"] for p in route["checkpoints"]
        ]
        if route["id"] == recommended:
            assert route["rank"] == 1
    assert "heatmap" not in data


@pytest.mark.parametrize(
    ("weather", "status"),
    [
        (None, "insufficient_data"),
        ({"wind_mph": 60, "rain_in_hr": 0, "snow_in_hr": 0}, "no_eligible_route"),
    ],
)
def test_missing_or_no_travel_weather_never_recommends(monkeypatch, weather, status):
    def forecasts(self, points, start, end, deadline):
        if weather is None:
            return {point: Forecast({}, "PROVIDER_ERROR") for point in points}
        from datetime import timedelta

        hours = {}
        while start <= end:
            hours[start] = (weather, dict.fromkeys(("wind", "rain", "snow")))
            start += timedelta(hours=1)
        return {point: Forecast(hours) for point in points}

    monkeypatch.setattr("apps.analysis.assessment.SampleWeather.get_hourly", forecasts)
    data = (
        APIClient()
        .post("/api/v1/route-previews?assessment=weather", TRIP, format="json")
        .json()
    )
    assert data["recommendation"]["status"] == status
    assert data["recommendation"]["route_id"] is None
    assert all(
        not route["eligible"] and route["rank"] is None for route in data["routes"]
    )
    if weather is None:
        assert all(
            route["summary"]["risk_miles"]["low"] == 0 for route in data["routes"]
        )


def test_budget_failure_returns_422_instead_of_omitting_checkpoints(monkeypatch):
    def failed(*args):
        raise WeatherBudgetExceeded()

    monkeypatch.setattr("apps.analysis.assessment.SampleWeather.get_hourly", failed)
    response = APIClient().post(
        "/api/v1/route-previews?assessment=weather", TRIP, format="json"
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "WEATHER_BUDGET_EXCEEDED"


def test_invalid_assessment_query_is_rejected():
    assert (
        APIClient()
        .post("/api/v1/route-previews?assessment=unsafe", TRIP, format="json")
        .status_code
        == 400
    )
