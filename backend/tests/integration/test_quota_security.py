"""Registered release checks at the full API and real weather-adapter boundaries."""

import time
from datetime import UTC, datetime, timedelta

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.analysis.providers import SAMPLE_PLACES, SampleRouting
from apps.api.analysis import RouteAnalysisView
from apps.routing.tomtom import ProviderBadResponse, ProviderQuotaExhausted
from apps.weather.provider import OpenMeteo, WeatherBudget, WeatherBudgetExceeded

NOW = datetime(2026, 11, 26, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Chicago", "coordinates": list(SAMPLE_PLACES[0].coordinates)},
    "destination": {
        "label": "Detroit",
        "coordinates": list(SAMPLE_PLACES[1].coordinates),
    },
    "departure_time": NOW.isoformat(),
    "load_weight_lb": 0,
    "checkpoint_interval_miles": 50,
}


@pytest.fixture(autouse=True)
def isolated_api(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.setattr(RouteAnalysisView, "now", staticmethod(lambda: NOW))
    cache.clear()


def test_full_analysis_throttle_stops_routing_before_fourth_dispatch(monkeypatch):
    calls = []

    class Routing(SampleRouting):
        def get_routes(self, *args, **kwargs):
            calls.append(1)
            return super().get_routes(*args, **kwargs)

    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("mock", None, Routing())
    )
    client = APIClient()
    for _ in range(3):
        assert (
            client.post("/api/v1/route-analyses", TRIP, format="json").status_code
            == 200
        )
    denied = client.post("/api/v1/route-analyses", TRIP, format="json")
    assert denied.status_code == 429
    assert denied.json()["error"]["code"] == "RATE_LIMITED"
    assert 0 < int(denied["Retry-After"]) <= 60
    assert len(calls) == 3


def test_provider_quota_keeps_geometry_but_never_recommends_missing_weather(
    monkeypatch,
):
    calls = []

    class Transport:
        def get(self, params, deadline):
            calls.append(params)
            raise ProviderQuotaExhausted("private provider body")

    monkeypatch.setattr(
        "apps.analysis.complete.SampleWeather",
        lambda: OpenMeteo(Transport(), WeatherBudget(50, 12, 1000, 30)),
    )
    response = APIClient().post("/api/v1/route-analyses", TRIP, format="json")
    assert response.status_code == 200
    data = response.json()
    assert len(calls) == 1
    assert len(data["routes"]) == 3
    assert data["recommendation"]["status"] == "insufficient_data"
    assert data["recommendation"]["route_id"] is None
    assert all(not route["eligible"] for route in data["routes"])
    assert all(
        point["weather"]["wind_mph"] is None
        and point["missing_reasons"]["wind"] == "QUOTA_EXHAUSTED"
        for route in data["routes"]
        for point in route["checkpoints"]
    )
    assert all(
        level == "unknown" for row in data["heatmap"]["risk_grid"] for level in row
    )
    assert "WEATHER_QUOTA_EXHAUSTED" in [
        warning["code"] for warning in data["warnings"]
    ]
    assert "private" not in response.content.decode()
    assert response["Cache-Control"] == "no-store"


@pytest.mark.parametrize("expired", [False, True])
def test_budget_and_expired_deadline_make_no_weather_dispatch(expired):
    calls = []

    class Transport:
        def get(self, *args):
            calls.append(args)
            raise AssertionError("Forbidden dispatch")

    provider = OpenMeteo(Transport(), WeatherBudget(1, 2, 2, 30))
    if expired:
        result = provider.get_hourly(((1, 2),), NOW, NOW, time.monotonic() - 1)
        assert result[(1, 2)].failure == "PROVIDER_ERROR"
    else:
        with pytest.raises(WeatherBudgetExceeded):
            provider.get_hourly(
                ((1, 2), (3, 4)), NOW, NOW + timedelta(days=1), time.monotonic() + 30
            )
    assert calls == []


def test_bad_weather_is_not_retried_and_remains_explicitly_missing():
    calls = []

    class Transport:
        def get(self, *args):
            calls.append(1)
            raise ProviderBadResponse("private response")

    result = OpenMeteo(Transport(), WeatherBudget(50, 12, 1000, 30)).get_hourly(
        ((1, 2),), NOW, NOW, time.monotonic() + 30
    )
    assert calls == [1]
    assert result[(1, 2)].failure == "PROVIDER_ERROR"


def test_hosted_live_cannot_dispatch_without_recorded_gates(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("LIVE_GATES_APPROVED", "")
    monkeypatch.delenv("TOMTOM_API_KEY", raising=False)
    response = APIClient().post("/api/v1/route-analyses", TRIP, format="json")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "LIVE_NOT_CONFIGURED"
    assert "routes" not in response.json()
    assert response.json()["request_id"]
