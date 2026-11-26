"""Offline regressions for the independent defect review."""

import io
import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from http.client import IncompleteRead

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.analysis.complete import complete_analysis
from apps.analysis.providers import SAMPLE_PLACES, SampleRouting
from apps.api.analysis import RouteAnalysisView
from apps.api.trip import TripSerializer
from apps.risk.rules import classify_checkpoint
from apps.routing.http import TomTomHTTP
from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderTimeout,
    ProviderUnavailable,
    TomTomRouting,
    TruckProfile,
)
from apps.weather.forecast import align_weather, normalize_forecast
from apps.weather.http import WeatherHTTP
from apps.weather.provider import OpenMeteo, WeatherBudget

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


def forecast(rain, showers, rain_unit="mm", showers_unit="mm"):
    return normalize_forecast(
        {
            "utc_offset_seconds": 0,
            "hourly_units": {
                "wind_speed_10m": "mph",
                "rain": rain_unit,
                "showers": showers_unit,
                "snowfall": "inch",
            },
            "hourly": {
                "time": [(NOW + timedelta(hours=i)).isoformat() for i in range(60)],
                "wind_speed_10m": [0] * 60,
                "rain": [rain] * 60,
                "showers": [showers] * 60,
                "snowfall": [0] * 60,
            },
        }
    )


@pytest.mark.parametrize(
    "rain,showers,expected",
    [
        ("0.005", "25.395000000000003", "no_travel"),
        ("0.005", "25.395", "severe"),
        ("0.005", "25.394999999999999", "severe"),
        ("0.005", "2.535", "moderate"),
        ("0.005", "2.5349999999999999", "low"),
        ("0.005", "6.345", "high"),
        ("0.005", "6.3449999999999999", "moderate"),
        ("0.005", "12.695", "severe"),
        ("0.005", "12.6949999999999999", "high"),
    ],
)
def test_rain_component_precision_at_every_boundary(rain, showers, expected):
    aligned = align_weather(forecast(Decimal(rain), Decimal(showers)), NOW, exact=True)
    assert classify_checkpoint(aligned["weather"], 0).level == expected


def test_mixed_reported_units_are_aggregated_exactly():
    aligned = align_weather(
        forecast(Decimal("0.5"), Decimal("12.7"), "inch"), NOW, exact=True
    )
    assert classify_checkpoint(aligned["weather"], 0).level == "severe"


def test_extreme_decimal_exponents_fail_closed_without_unbounded_expansion():
    aligned = align_weather(forecast(Decimal("1e-999999999"), 0), NOW, exact=True)
    assert aligned["weather"]["rain_in_hr"] is None
    assert aligned["missing_reasons"]["rain"] == "INVALID_VALUE"
    assert classify_checkpoint(aligned["weather"], 0).level == "unknown"


def test_rain_no_travel_excludes_complete_route_and_grid(monkeypatch):
    class Weather:
        def get_hourly(self, points, *args):
            return {point: forecast(0.005, 25.395000000000003) for point in points}

    monkeypatch.setattr("apps.analysis.complete.SampleWeather", Weather)
    serializer = TripSerializer(data=TRIP, context={"now": NOW})
    serializer.is_valid(raise_exception=True)
    import time

    result = complete_analysis(
        serializer.validated_data, SampleRouting(), "mock", NOW, time.monotonic()
    )
    assert result["recommendation"]["status"] == "no_eligible_route"
    assert all(not route["eligible"] for route in result["routes"])
    assert all(
        point["risk"]["level"] == "no_travel"
        for route in result["routes"]
        for point in route["checkpoints"]
    )
    assert all(
        level == "no_travel" for row in result["heatmap"]["risk_grid"] for level in row
    )


def test_truncated_routing_body_is_sanitized_502(monkeypatch):
    class Reply(io.BytesIO):
        def read(self, size=-1):
            raise IncompleteRead(b"private provider body", 123)

        read1 = read

    class Opener:
        def open(self, *args, **kwargs):
            return Reply()

    monkeypatch.setattr("apps.routing.http.build_opener", lambda *args: Opener())
    transport = TomTomHTTP("synthetic-placeholder")
    with pytest.raises(ProviderUnavailable):
        transport.get("/search/2/search/abc.json", ())
    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("mock", None, TomTomRouting(transport))
    )
    monkeypatch.setattr(RouteAnalysisView, "now", staticmethod(lambda: NOW))
    cache.clear()
    response = APIClient().post("/api/v1/route-analyses", TRIP, format="json")
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "ROUTING_PROVIDER_ERROR"
    assert response.json()["request_id"]
    assert b"private" not in response.content


def test_routing_deadline_bounds_dispatch_and_each_body_read(monkeypatch):
    from apps.routing.http import routing_deadline

    clock = [100.0]
    calls = []

    class Reply(io.BytesIO):
        def read1(self, size=-1):
            calls.append("read")
            clock[0] += 2
            return b" "

    class Opener:
        def open(self, request, timeout):
            calls.append(timeout)
            return Reply()

    monkeypatch.setattr("apps.routing.http.time.monotonic", lambda: clock[0])
    monkeypatch.setattr("apps.routing.http.build_opener", lambda *args: Opener())
    with routing_deadline(101.0), pytest.raises(ProviderTimeout):
        TomTomHTTP("synthetic-placeholder").get("/search/2/search/abc.json", ())
    assert calls == [1.0, "read"]
    calls.clear()
    with routing_deadline(101.0), pytest.raises(ProviderTimeout):
        TomTomHTTP("synthetic-placeholder").get("/search/2/search/abc.json", ())
    assert calls == []


def test_deadline_context_is_reset_between_requests(monkeypatch):
    from apps.routing.http import remaining_timeout, routing_deadline

    with routing_deadline(0), pytest.raises(ProviderTimeout):
        remaining_timeout()
    assert remaining_timeout() == 8


def test_shared_deadline_reserves_local_work_and_serialization():
    from apps.analysis.deadline import AnalysisDeadline

    limit = AnalysisDeadline(130)
    assert limit.network_end == 128
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("apps.analysis.deadline.time.monotonic", lambda: 128.1)
        with pytest.raises(ProviderTimeout):
            limit.check_routing()
        limit.check()
        patch.setattr("apps.analysis.deadline.time.monotonic", lambda: 129.6)
        with pytest.raises(ProviderTimeout):
            limit.check()


def test_corridor_cooperatively_stops_without_clock_access():
    from apps.geo.corridor import build_corridor

    calls = []

    def check():
        calls.append(1)
        if len(calls) == 10:
            raise ProviderTimeout()

    with pytest.raises(ProviderTimeout):
        build_corridor((((-87, 41), (-83, 42)),), check=check)
    assert len(calls) == 10


def test_serialization_is_inside_the_absolute_deadline(monkeypatch):
    from apps.analysis.deadline import AnalysisDeadline
    from apps.api.responses import deadline_response

    clock = [100.0]
    monkeypatch.setattr("apps.api.responses.time.monotonic", lambda: clock[0])

    def encode(*args):
        clock[0] = 131.0
        return b"{}"

    monkeypatch.setattr("apps.api.responses.JSONRenderer.render", encode)
    with pytest.raises(ProviderTimeout):
        deadline_response({}, AnalysisDeadline(130))


def test_weather_transport_preserves_decimal_json_tokens(monkeypatch):
    import time

    from apps.weather.http import WeatherHTTP

    class Reply(io.BytesIO):
        status = 200

    class Connection:
        sock = None

        def request(self, *args, **kwargs):
            pass

        def getresponse(self):
            return Reply(b'{"rain":0.005,"showers":25.395000000000003}')

        def close(self):
            pass

    monkeypatch.setattr(
        "apps.weather.http.http.client.HTTPSConnection",
        lambda *args, **kwargs: Connection(),
    )
    result = WeatherHTTP().get((), time.monotonic() + 30)
    assert result == {
        "rain": Decimal("0.005"),
        "showers": Decimal("25.395000000000003"),
    }


@pytest.fixture(params=["1e9999999999999999999", "1e-9999999999999999999"])
def malformed_numeric_weather(monkeypatch, request):
    """Exercise the actual JSON decoder without contacting a provider."""
    body = ('{"hourly":{"rain":[' + request.param + "]}}").encode("ascii")
    connections = []

    class Reply(io.BytesIO):
        status = 200

    class Connection:
        sock = None

        def __init__(self):
            self.closed = False
            self.requests = 0

        def request(self, *args, **kwargs):
            self.requests += 1

        def getresponse(self):
            return Reply(body)

        def close(self):
            self.closed = True

    def connect(host, timeout):
        assert host == "api.open-meteo.com"
        assert 0 < timeout <= 8
        connection = Connection()
        connections.append(connection)
        return connection

    monkeypatch.setattr("apps.weather.http.http.client.HTTPSConnection", connect)
    return connections


def test_weather_decoder_numeric_failure_is_typed(malformed_numeric_weather):
    with pytest.raises(ProviderBadResponse, match=r"^Invalid forecast JSON\.$"):
        WeatherHTTP().get((), time.monotonic() + 30)
    assert len(malformed_numeric_weather) == 1
    assert malformed_numeric_weather[0].closed
    assert malformed_numeric_weather[0].requests == 1


def test_weather_decoder_numeric_failure_preserves_routes_without_recommendation(
    monkeypatch, malformed_numeric_weather
):
    monkeypatch.setattr(
        "apps.analysis.complete.SampleWeather",
        lambda: OpenMeteo(WeatherHTTP(), WeatherBudget(50, 52, 40000, 30)),
    )
    monkeypatch.setattr(
        "apps.api.analysis.providers", lambda: ("mock", None, SampleRouting())
    )
    monkeypatch.setattr(RouteAnalysisView, "now", staticmethod(lambda: NOW))
    cache.clear()
    response = APIClient().post("/api/v1/route-analyses", TRIP, format="json")
    assert response.status_code == 200
    result = response.json()
    assert result["recommendation"] == {
        "status": "insufficient_data",
        "route_id": None,
        "deciding_criterion": None,
        "comparison": None,
    }
    expected_routes = SampleRouting().get_routes(
        SAMPLE_PLACES[0].coordinates, SAMPLE_PLACES[1].coordinates, NOW, TruckProfile()
    )
    assert len(result["routes"]) == len(expected_routes) == 3
    eta_points = set()
    for route, expected in zip(result["routes"], expected_routes, strict=True):
        assert route["geometry"] == {
            "type": "LineString",
            "coordinates": [list(point) for point in expected.geometry],
        }
        assert not route["eligible"]
        assert route["rank"] is None
        assert route["ineligibility_reasons"] == [
            {"code": "INSUFFICIENT_WEATHER_DATA", "checkpoint_index": 0}
        ]
        assert route["checkpoints"]
        for checkpoint in route["checkpoints"]:
            eta_points.add(tuple(checkpoint["coordinates"]))
            assert checkpoint["weather"] == dict.fromkeys(
                ("wind_mph", "rain_in_hr", "snow_in_hr")
            )
            assert checkpoint["weather_timestamps"] == dict.fromkeys(
                ("wind", "rain", "snow")
            )
            assert checkpoint["missing_reasons"] == dict.fromkeys(
                ("wind", "rain", "snow"), "PROVIDER_ERROR"
            )
            assert checkpoint["risk"]["level"] == "unknown"
            assert checkpoint["risk"]["data_status"] == "missing"
    assert {warning["code"] for warning in result["warnings"]} >= {
        "WEATHER_UNAVAILABLE",
        "WEATHER_PARTIAL",
    }
    heatmap = result["heatmap"]
    assert heatmap["cells"]
    assert len(heatmap["risk_grid"]) == 49
    assert all(
        row == ["unknown"] * len(heatmap["cells"]) for row in heatmap["risk_grid"]
    )
    grid_points = {tuple(cell["center"]) for cell in heatmap["cells"]} - eta_points
    # Invalid responses are not retried: one request per ETA/grid chunk.
    assert (
        len(malformed_numeric_weather)
        == (len(eta_points) + 49) // 50 + (len(grid_points) + 49) // 50
    )
    assert all(c.closed and c.requests == 1 for c in malformed_numeric_weather)
