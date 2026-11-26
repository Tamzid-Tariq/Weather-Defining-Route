from datetime import UTC, datetime

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.analysis.providers import SAMPLE_PLACES
from apps.api.analysis import RouteAnalysisView
from apps.weather.forecast import Forecast
from apps.weather.provider import WeatherBudget

NOW = datetime(2026, 11, 26, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Chicago", "coordinates": list(SAMPLE_PLACES[0].coordinates)},
    "destination": {
        "label": "Detroit",
        "coordinates": list(SAMPLE_PLACES[1].coordinates),
    },
    "departure_time": "2026-11-26T12:00:00Z",
    "load_weight_lb": 0,
    "checkpoint_interval_miles": 50,
}


@pytest.fixture(autouse=True)
def setup(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.setattr(RouteAnalysisView, "now", staticmethod(lambda: NOW))
    cache.clear()


def post(trip=None):
    return APIClient().post("/api/v1/route-analyses", trip or TRIP, format="json")


def test_complete_analysis_contract_and_heatmap_are_independent_of_rank():
    response = post()
    assert response.status_code == 200
    data = response.json()
    assert set(data) == {
        "analysis_id",
        "generated_at",
        "provider_mode",
        "rules_version",
        "request",
        "routes",
        "recommendation",
        "heatmap",
        "warnings",
    }
    heatmap = data["heatmap"]
    assert heatmap["offset_hours"] == list(range(49))
    assert heatmap["reference_time"] == TRIP["departure_time"]
    assert 0 < len(heatmap["cells"]) <= 200 and len(heatmap["risk_grid"]) == 49
    assert all(len(row) == len(heatmap["cells"]) for row in heatmap["risk_grid"])
    assert data["recommendation"]["status"] == "recommended"
    assert data["routes"][0]["warnings"] == []
    assert response.headers["Cache-Control"] == "no-store"


def test_grid_only_failure_keeps_eta_recommendation(monkeypatch):
    from apps.analysis.assessment import SampleWeather

    original = SampleWeather.get_hourly
    calls = []

    def hourly(self, points, start, end, deadline):
        calls.append(points)
        if len(calls) == 1:
            return original(self, points, start, end, deadline)
        return {point: Forecast({}, "PROVIDER_ERROR") for point in points}

    monkeypatch.setattr(SampleWeather, "get_hourly", hourly)
    data = post().json()
    assert data["recommendation"]["status"] == "recommended"
    assert all(
        level == "unknown" for row in data["heatmap"]["risk_grid"] for level in row
    )
    assert "WEATHER_PARTIAL" in [warning["code"] for warning in data["warnings"]]


def test_zero_routes_has_null_heatmap():
    data = post(
        {**TRIP, "destination": {"label": "Other", "coordinates": [0, 0]}}
    ).json()
    assert data["routes"] == [] and data["heatmap"] is None
    assert data["recommendation"]["status"] == "no_routes"


def test_unsupported_geometry_is_422_before_weather(monkeypatch):
    from apps.routing.tomtom import ProviderRoute

    class Routing:
        def get_routes(self, *args, **kwargs):
            return [ProviderRoute(0, ((0, 70), (1, 71)), 200000, 3600, None)]

    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("mock", None, Routing())
    )
    monkeypatch.setattr(
        "apps.analysis.assessment.SampleWeather.get_hourly",
        lambda *args: pytest.fail("Weather fetched"),
    )
    response = post()
    assert (
        response.status_code == 422
        and response.json()["error"]["code"] == "UNSUPPORTED_GEOMETRY"
    )


@pytest.mark.parametrize(
    "failure,status",
    [("PROVIDER_ERROR", "insufficient_data"), ("QUOTA_EXHAUSTED", "insufficient_data")],
)
def test_entire_weather_failure_is_explicit_and_quota_stops_grid(
    monkeypatch, failure, status
):
    calls = []

    def hourly(self, points, *args):
        calls.append(points)
        return {point: Forecast({}, failure) for point in points}

    monkeypatch.setattr("apps.analysis.assessment.SampleWeather.get_hourly", hourly)
    data = post().json()
    assert data["recommendation"]["status"] == status
    assert all(
        not route["eligible"] and route["summary"]["risk_miles"]["low"] == 0
        for route in data["routes"]
    )
    assert all(
        level == "unknown" for row in data["heatmap"]["risk_grid"] for level in row
    )
    if failure == "QUOTA_EXHAUSTED":
        assert len(calls) == 1
        assert "WEATHER_QUOTA_EXHAUSTED" in [
            warning["code"] for warning in data["warnings"]
        ]


def test_live_eta_reservation_precedes_grid_and_never_exceeds_limits(monkeypatch):
    from apps.analysis.assessment import SampleWeather
    from apps.analysis.providers import SampleRouting

    calls = []

    class Weather:
        def __init__(self, transport, budget):
            self.budget = budget

        def get_hourly(self, points, start, end, deadline):
            from apps.analysis.complete import reservation

            attempts, units = reservation(points, start, end, self.budget.chunk_size)
            calls.append((points, attempts, units, self.budget))
            return SampleWeather().get_hourly(points, start, end, deadline)

    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("live", None, SampleRouting())
    )
    monkeypatch.setattr("apps.analysis.complete.OpenMeteo", Weather)
    monkeypatch.setattr(
        "apps.analysis.complete.live_budget", lambda: WeatherBudget(50, 4, 150, 30)
    )
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-4")
    data = post().json()
    assert data["recommendation"]["status"] == "recommended"
    assert len(calls) == 2
    assert sum(call[1] for call in calls) <= 4 and sum(call[2] for call in calls) <= 150
    assert len(calls[0][0]) == len(
        set(
            tuple(point["coordinates"])
            for route in data["routes"]
            for point in route["checkpoints"]
        )
    )
    assert data["heatmap"]["cell_width_miles"] > 25


def test_budget_cannot_fit_eta_fails_before_weather(monkeypatch):
    from apps.analysis.providers import SampleRouting

    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("live", None, SampleRouting())
    )
    monkeypatch.setattr(
        "apps.analysis.complete.live_budget", lambda: WeatherBudget(50, 2, 1, 30)
    )
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-4")
    monkeypatch.setattr(
        "apps.analysis.complete.OpenMeteo",
        lambda *args: pytest.fail("Weather dispatched"),
    )
    response = post()
    assert (
        response.status_code == 422
        and response.json()["error"]["code"] == "WEATHER_BUDGET_EXCEEDED"
    )


def test_no_travel_is_never_recommended_in_complete_analysis():
    data = post({**TRIP, "load_weight_lb": 35000}).json()
    assert data["recommendation"]["status"] == "no_eligible_route"
    assert all(
        not route["eligible"]
        and any(
            reason["code"] == "NO_TRAVEL_CONDITION"
            for reason in route["ineligibility_reasons"]
        )
        for route in data["routes"]
    )


def test_eta_can_use_entire_attempt_budget_without_losing_recommendation(monkeypatch):
    from apps.analysis.assessment import SampleWeather
    from apps.analysis.providers import SampleRouting

    calls = []

    class Weather:
        def __init__(self, *args):
            pass

        def get_hourly(self, points, *args):
            calls.append(points)
            return SampleWeather().get_hourly(points, *args)

    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("live", None, SampleRouting())
    )
    monkeypatch.setattr("apps.analysis.complete.OpenMeteo", Weather)
    monkeypatch.setattr(
        "apps.analysis.complete.live_budget", lambda: WeatherBudget(50, 2, 1000, 30)
    )
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-4")
    data = post().json()
    assert data["recommendation"]["status"] == "recommended" and len(calls) == 1
    assert all(
        level == "unknown" for row in data["heatmap"]["risk_grid"] for level in row
    )
    assert any(warning["code"] == "WEATHER_PARTIAL" for warning in data["warnings"])


def test_expired_total_weather_deadline_never_dispatches(monkeypatch):
    from apps.analysis.complete import complete_analysis
    from apps.analysis.providers import SampleRouting
    from apps.api.trip import TripSerializer

    monkeypatch.setattr(
        "apps.analysis.complete.live_budget", lambda: WeatherBudget(50, 12, 1000, 30)
    )
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-4")
    monkeypatch.setattr(
        "apps.weather.http.WeatherHTTP.get",
        lambda *args: pytest.fail("Expired HTTP request"),
    )
    serializer = TripSerializer(data=TRIP, context={"now": NOW})
    serializer.is_valid(raise_exception=True)
    from apps.routing.tomtom import ProviderTimeout

    monkeypatch.setattr(
        SampleRouting,
        "get_routes",
        lambda *args, **kwargs: pytest.fail("Expired routing request"),
    )
    with pytest.raises(ProviderTimeout):
        complete_analysis(serializer.validated_data, SampleRouting(), "live", NOW, -100)


def test_shared_full_fixture_matches_backend_contract():
    import json
    from pathlib import Path

    expected = json.loads(
        (
            Path(__file__).resolve().parents[3] / "contracts" / "route-analysis.json"
        ).read_text(encoding="utf-8")
    )
    actual = post(expected["request"]).json()
    actual["analysis_id"] = expected["analysis_id"]

    def compare(a, b):
        if isinstance(b, dict):
            assert a.keys() == b.keys()
            for key in b:
                compare(a[key], b[key])
        elif isinstance(b, list):
            assert len(a) == len(b)
            for x, y in zip(a, b, strict=True):
                compare(x, y)
        elif isinstance(b, float):
            assert a == pytest.approx(b, rel=0, abs=1e-9)
        else:
            assert a == b

    compare(actual, expected)


@pytest.mark.parametrize(
    "method,path,payload,expected",
    [
        ("get", "/api/v1/route-analyses", None, 405),
        ("post", "/api/v1/route-analyses?unexpected=1", TRIP, 400),
        ("post", "/api/v1/route-analyses", {}, 400),
    ],
)
def test_analysis_invalid_requests_are_standard_envelopes(
    method, path, payload, expected
):
    response = getattr(APIClient(), method)(path, payload, format="json")
    assert response.status_code == expected
    assert set(response.json()) == {"error", "request_id"}
