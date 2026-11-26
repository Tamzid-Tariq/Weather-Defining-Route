from copy import deepcopy
from datetime import UTC, datetime, timedelta

import pytest

from apps.routing.tomtom import (
    ProviderBadResponse,
    TomTomRouting,
    TruckProfile,
    normalize_routes,
    route_cache_key,
)

DEPARTURE = datetime(2026, 11, 27, 8, tzinfo=UTC)


def route(delta=0):
    return {
        "summary": {"lengthInMeters": 100000, "travelTimeInSeconds": 3600},
        "legs": [
            {
                "points": [
                    {"longitude": 0, "latitude": 0},
                    {"longitude": 0.5, "latitude": delta},
                    {"longitude": 1, "latitude": 0},
                ]
            }
        ],
        "progress": [
            {"distanceInMeters": 0, "travelTimeInSeconds": 0},
            {"distanceInMeters": 50000, "travelTimeInSeconds": 600},
            {"distanceInMeters": 100000, "travelTimeInSeconds": 3600},
        ],
    }


class Transport:
    def __init__(self, payload):
        self.payload, self.calls = payload, []

    def get(self, path, params):
        self.calls.append((path, params))
        return deepcopy(self.payload)


@pytest.mark.parametrize("count", [0, 1, 2, 3])
def test_distinct_routes_when_available_and_truck_request(count):
    transport = Transport({"routes": [route(n) for n in range(count)]})
    routes = TomTomRouting(transport).get_routes(
        (0, 0), (1, 0), DEPARTURE, TruckProfile()
    )
    assert [r.provider_index for r in routes] == list(range(count))
    assert len({r.geometry for r in routes}) == count
    assert len(transport.calls) == 1
    path, params = transport.calls[0]
    assert path == "/routing/1/calculateRoute/0,0:0,1/json"
    assert ("maxAlternatives", "2") in params
    assert ("travelMode", "truck") in params
    assert ("departAt", "2026-11-27T08:00:00Z") in params
    assert ("extendedRouteRepresentation", "travelTime") in params
    assert not any("weight" in key.lower() for key, _ in params)
    if routes:
        assert routes[0].progress == ((0, 0), (50000, 600), (100000, 3600))


def test_duplicate_geometry_does_not_create_an_alternative_or_renumber():
    routes = normalize_routes({"routes": [route(0), route(0), route(1)]})
    assert [r.provider_index for r in routes] == [0, 2]


@pytest.mark.parametrize(
    "payload", [None, {}, {"routes": None}, {"routes": [{}]}, {"routes": [route()] * 4}]
)
def test_malformed_payload_is_failure_not_no_routes(payload):
    with pytest.raises(ProviderBadResponse):
        normalize_routes(payload)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("lengthInMeters", 0),
        ("travelTimeInSeconds", -1),
        ("travelTimeInSeconds", True),
        ("lengthInMeters", float("inf")),
    ],
)
def test_invalid_metrics(field, value):
    raw = route()
    raw["summary"][field] = value
    with pytest.raises(ProviderBadResponse):
        normalize_routes({"routes": [raw]})


def test_bad_progress_survives_as_explicit_eta_fallback_not_fake_profile():
    raw = route()
    raw["progress"][1]["travelTimeInSeconds"] = -1
    assert normalize_routes({"routes": [raw]})[0].progress is None


def test_cache_identity_is_exact_and_utc_normalized_without_storing_data():
    args = ((0, 0), (1, 0), DEPARTURE, TruckProfile())
    key = route_cache_key(*args)
    assert key != route_cache_key((0.000000001, 0), *args[1:])
    assert key != route_cache_key(
        args[0], args[1], DEPARTURE + timedelta(seconds=1), args[3]
    )
    assert key != route_cache_key(*args, max_routes=2)
    assert key == route_cache_key(args[0], args[1], DEPARTURE.astimezone(), args[3])


def test_unrepresentable_provider_arrival_is_a_bad_response():
    raw = route()
    raw["summary"]["travelTimeInSeconds"] = 1e300
    provider = TomTomRouting(Transport({"routes": [raw]}))
    with pytest.raises(ProviderBadResponse):
        provider.get_routes((0, 0), (1, 0), DEPARTURE, TruckProfile())


def test_cache_identity_rejects_naive_departure():
    with pytest.raises(ValueError):
        route_cache_key((0, 0), (1, 0), DEPARTURE.replace(tzinfo=None), TruckProfile())
