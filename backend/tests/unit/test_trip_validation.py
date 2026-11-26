from copy import deepcopy
from datetime import UTC, datetime

import pytest

from apps.api.trip import TripSerializer

NOW = datetime(2026, 11, 26, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Origin", "coordinates": [-87.6, 41.8]},
    "destination": {"label": "Destination", "coordinates": [-83, 42.3]},
    "departure_time": "2026-11-26T18:00:00+06:00",
    "load_weight_lb": 35000,
}


def test_valid_trip_normalizes_utc_and_defaults_interval():
    serializer = TripSerializer(data=TRIP, context={"now": NOW})
    assert serializer.is_valid(), serializer.errors
    assert serializer.validated_data["departure_time"] == NOW
    assert serializer.data["departure_time"] == "2026-11-26T12:00:00Z"
    assert serializer.data["checkpoint_interval_miles"] == 25


@pytest.mark.parametrize("weight", [0, 100000])
@pytest.mark.parametrize("interval", [10, 25, 50])
def test_valid_bounds(weight, interval):
    data = {**TRIP, "load_weight_lb": weight, "checkpoint_interval_miles": interval}
    assert TripSerializer(data=data, context={"now": NOW}).is_valid()


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("load_weight_lb", n)
        for n in [
            True,
            False,
            -1,
            100001,
            1.5,
            1.0,
            "1",
            None,
            float("nan"),
            float("inf"),
        ]
    ]
    + [("checkpoint_interval_miles", n) for n in [True, 1, 25.0, "25", None]]
    + [
        ("departure_time", n)
        for n in [
            "2026-11-26T12:00:00",
            "2026-11-26",
            "2026-11-26T11:59:59Z",
            "2026-11-28T12:00:01Z",
            "2026-02-30T12:00:00Z",
            "2026-11-26T12:00:00+25:00",
            True,
            None,
        ]
    ],
)
def test_invalid_scalar(field, value):
    serializer = TripSerializer(data={**TRIP, field: value}, context={"now": NOW})
    assert not serializer.is_valid()
    assert field in serializer.errors


@pytest.mark.parametrize(
    "coordinates",
    [[0, 91], [181, 0], [True, 0], [0, float("inf")], [0], ["0", 0], None],
)
def test_invalid_coordinates(coordinates):
    data = deepcopy(TRIP)
    data["origin"]["coordinates"] = coordinates
    assert not TripSerializer(data=data, context={"now": NOW}).is_valid()


@pytest.mark.parametrize(
    "field", ["origin", "destination", "departure_time", "load_weight_lb"]
)
def test_required_fields(field):
    data = deepcopy(TRIP)
    del data[field]
    serializer = TripSerializer(data=data, context={"now": NOW})
    assert not serializer.is_valid()
    assert field in serializer.errors


def test_unknown_fields_and_identical_endpoints():
    for data in [
        {**TRIP, "surprise": 1},
        {**TRIP, "origin": {**TRIP["origin"], "surprise": 1}},
        {**TRIP, "destination": TRIP["origin"]},
    ]:
        assert not TripSerializer(data=data, context={"now": NOW}).is_valid()


@pytest.mark.parametrize("label", ["", "   ", "x" * 201, True, 123])
def test_invalid_labels(label):
    data = {**TRIP, "origin": {**TRIP["origin"], "label": label}}
    assert not TripSerializer(data=data, context={"now": NOW}).is_valid()


def test_exact_48h_boundary():
    data = {**TRIP, "departure_time": "2026-11-28T12:00:00Z"}
    assert TripSerializer(data=data, context={"now": NOW}).is_valid()


@pytest.mark.parametrize(
    "departure", ["2026-11-26T12:00:00+00:99", "0001-01-01T00:00:00+06:00"]
)
def test_invalid_offset_or_overflow_timestamp_is_a_validation_error(departure):
    assert not TripSerializer(
        data={**TRIP, "departure_time": departure}, context={"now": NOW}
    ).is_valid()


def test_oversized_integer_coordinate_is_rejected_without_overflow():
    data = {**TRIP, "origin": {**TRIP["origin"], "coordinates": [10**500, 0]}}
    assert not TripSerializer(data=data, context={"now": NOW}).is_valid()
