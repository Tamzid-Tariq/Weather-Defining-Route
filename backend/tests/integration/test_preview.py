import json
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.analysis.preview import preview_trip
from apps.analysis.providers import SAMPLE_PLACES, SampleRouting, providers
from apps.api.preview import RoutePreviewView
from apps.geo.geometry import METERS_PER_MILE, TooManyCheckpoints
from apps.routing.tomtom import (
    ProviderQuotaExhausted,
    ProviderRoute,
    ProviderUnavailable,
)

NOW = datetime(2026, 11, 26, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Chicago", "coordinates": list(SAMPLE_PLACES[0].coordinates)},
    "destination": {
        "label": "Detroit",
        "coordinates": list(SAMPLE_PLACES[1].coordinates),
    },
    "departure_time": "2026-11-26T12:00:00Z",
    "load_weight_lb": 35000,
    "checkpoint_interval_miles": 25,
}


@pytest.fixture(autouse=True)
def environment(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.setattr(RoutePreviewView, "now", staticmethod(lambda: NOW))
    cache.clear()


def test_preview_contract_runs_sampling_and_eta_without_weather():
    response = APIClient().post("/api/v1/route-previews", TRIP, format="json")
    assert response.status_code == 200
    data = response.json()
    assert data["provider_mode"] == "mock"
    assert data["assessment"] == "not_performed"
    assert "recommendation" not in data and "heatmap" not in data
    assert len(data["routes"]) == 3
    assert response.headers["Cache-Control"] == "no-store"
    for route in data["routes"]:
        assert route["eta_method"] == "provider_profile"
        checkpoints = route["checkpoints"]
        assert checkpoints[0]["coordinates"] == TRIP["origin"]["coordinates"]
        assert checkpoints[-1]["coordinates"] == TRIP["destination"]["coordinates"]
        assert [p["distance_miles"] for p in checkpoints[:-1]] == pytest.approx(
            [i * 25 for i in range(len(checkpoints) - 1)]
        )
        assert checkpoints[-1]["distance_miles"] == route["distance_miles"]
        assert route["arrival_time"] == (
            NOW + timedelta(seconds=route["duration_seconds"])
        ).isoformat().replace("+00:00", "Z")
        assert len(checkpoints) == len(route["zones"])
        assert sum(
            z["end_miles"] - z["start_miles"] for z in route["zones"]
        ) == pytest.approx(route["distance_miles"])
        assert all("risk" not in p and "weather" not in p for p in checkpoints)


def test_search_validation_and_mock_label():
    client = APIClient()
    response = client.get("/api/v1/places?q=Chi")
    assert response.status_code == 200
    assert response.headers["X-Provider-Mode"] == "mock"
    assert response.json()["places"][0]["coordinates"] == TRIP["origin"]["coordinates"]
    for query in [
        "q=ab",
        "q=abc&limit=6",
        "q=abc&limit=1.0",
        "q=abc&unknown=x",
        "q=abc&q=def",
    ]:
        assert client.get("/api/v1/places?" + query).status_code == 400
    assert client.get("/api/v1/places?q=unknown").json() == {"places": []}


def test_malformed_json_content_types_methods_and_unknown_fields():
    client = APIClient()
    assert (
        client.post(
            "/api/v1/route-previews", "{", content_type="application/json"
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/route-previews", "text", content_type="text/plain"
        ).status_code
        == 415
    )
    assert client.get("/api/v1/route-previews").status_code == 405
    cache.clear()
    response = client.post(
        "/api/v1/route-previews", {**TRIP, "extra": 1}, format="json"
    )
    assert response.status_code == 400
    assert "extra" in response.json()["error"]["fields"]


def test_no_routes_is_explicit_and_not_a_synthetic_fallback():
    trip = deepcopy(TRIP)
    trip["destination"]["coordinates"] = [0, 0]
    response = APIClient().post("/api/v1/route-previews", trip, format="json")
    assert response.status_code == 200
    assert response.json()["routes"] == []
    assert response.json()["warnings"] == ["NO_ROUTES"]


@pytest.mark.parametrize("gates", ["", "FT-1", "FT-5", "FT-1 FT-5"])
def test_live_fails_closed_without_complete_setup(monkeypatch, gates):
    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("LIVE_GATES_APPROVED", gates)
    monkeypatch.delenv("TOMTOM_API_KEY", raising=False)
    with pytest.raises(ProviderUnavailable):
        providers()
    response = APIClient().post("/api/v1/route-previews", TRIP, format="json")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "LIVE_NOT_CONFIGURED"
    assert "routes" not in response.json()


def test_cross_route_cap_preflight_rejects_before_sampling(monkeypatch):
    class LargeRoutes:
        def get_routes(self, *args, **kwargs):
            return [
                ProviderRoute(i, ((0, 0), (1, 0)), 9000 * METERS_PER_MILE, 36000, None)
                for i in range(3)
            ]

    def forbidden(*args):
        raise AssertionError("Sampling occurred before cross-route cap check.")

    monkeypatch.setattr("apps.analysis.preview.sample_checkpoints", forbidden)
    trip = {**TRIP, "departure_time": NOW}
    with pytest.raises(TooManyCheckpoints):
        preview_trip(trip, LargeRoutes(), "mock")


def test_api_quota_failure_is_sanitized_and_never_falls_back(monkeypatch):
    class FailedRouting:
        def get_routes(self, *args, **kwargs):
            raise ProviderQuotaExhausted("provider private body", retry_after=30)

    monkeypatch.setattr(
        "apps.api.preview.providers", lambda: ("live", None, FailedRouting())
    )
    response = APIClient().post("/api/v1/route-previews", TRIP, format="json")
    assert response.status_code == 503
    assert "private" not in str(response.content)
    assert response.headers["Retry-After"] == "30"
    assert "routes" not in response.json()


def test_request_throttling_returns_retry_after():
    client = APIClient()
    for _ in range(3):
        assert (
            client.post("/api/v1/route-previews", TRIP, format="json").status_code
            == 200
        )
    response = client.post("/api/v1/route-previews", TRIP, format="json")
    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0
    assert response.json()["error"]["code"] == "RATE_LIMITED"


def test_sample_provider_only_supports_declared_fixture_pairs():
    assert SampleRouting().get_routes((0, 0), (1, 1), NOW, None) == []


def test_shared_fixture_matches_the_route_preview_contract():
    expected = json.loads(
        (
            Path(__file__).resolve().parents[3] / "contracts" / "route-preview.json"
        ).read_text()
    )
    response = APIClient().post(
        "/api/v1/route-previews",
        {
            **TRIP,
            "checkpoint_interval_miles": 50,
            "origin": {**TRIP["origin"], "label": "Chicago, IL, USA"},
            "destination": {**TRIP["destination"], "label": "Detroit, MI, USA"},
        },
        format="json",
    )
    assert response.status_code == 200

    def compare(actual, reference):
        if isinstance(reference, dict):
            assert actual.keys() == reference.keys()
            for key in reference:
                compare(actual[key], reference[key])
        elif isinstance(reference, list):
            assert len(actual) == len(reference)
            for value, wanted in zip(actual, reference, strict=True):
                compare(value, wanted)
        elif isinstance(reference, float):
            # Permit platform math-library roundoff, below the geometry tolerance.
            assert actual == pytest.approx(reference, rel=0, abs=1e-9)
        else:
            assert actual == reference

    compare(response.json(), expected)


def test_unexpected_error_is_sanitized_in_response_and_logs(monkeypatch, caplog):
    def failure():
        raise RuntimeError("private-provider-content")

    monkeypatch.setattr("apps.api.preview.providers", failure)
    response = APIClient().get("/api/v1/places?q=Chicago")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "private-provider-content" not in str(response.content)
    assert "private-provider-content" not in caplog.text
