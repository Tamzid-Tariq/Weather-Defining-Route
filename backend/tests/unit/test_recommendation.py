from fractions import Fraction
from itertools import permutations

import pytest

from apps.geo.geometry import METERS_PER_MILE as MI
from apps.risk.models import CheckpointRisk, Level
from apps.risk.summary import RankedRoute, attribute_zones, rank_routes, summarize_route


def risk(level, status="ok"):
    return CheckpointRisk(
        Level(level), status, None if level == "unknown" else Level(level)
    )


def route(
    index, levels=("low", "low"), statuses=("ok", "ok"), duration=3600, length=100 * MI
):
    risks = tuple(
        risk(level, status) for level, status in zip(levels, statuses, strict=True)
    )
    offsets = tuple(i * length / (len(risks) - 1) for i in range(len(risks)))
    return RankedRoute(
        f"route-{index}", index, duration, summarize_route(offsets, risks), risks
    )


def test_centered_worked_example():
    offsets = tuple(n * MI for n in (0, 25, 50, 75, 100))
    assert attribute_zones(offsets) == tuple(
        Fraction(str(n * MI)) for n in (12.5, 25, 25, 25, 12.5)
    )
    summary = summarize_route(
        offsets, tuple(risk(n) for n in ("low", "moderate", "high", "low", "severe"))
    )
    assert summary.average == Fraction(9, 8)
    data = summary.as_dict()
    assert data["risk_miles"] == {
        "low": 37.5,
        "moderate": 25,
        "high": 25,
        "severe": 12.5,
        "no_travel": 0,
        "unknown": 0,
    }
    assert sum(data["risk_miles"].values()) == 100


@pytest.mark.parametrize("known_fraction", [0.8, 0.99])
def test_even_high_coverage_incomplete_route_is_excluded(known_fraction):
    offsets = (0, (2 * known_fraction - 1) * 100, 100)
    risks = (risk("low"), risk("low"), risk("unknown", "missing"))
    summary = summarize_route(offsets, risks)
    assert summary.as_dict()["data_coverage_ratio"] == pytest.approx(known_fraction)
    assert summary.average == 0
    recommendation, ranks = rank_routes((RankedRoute("x", 0, 100, summary, risks),))
    assert recommendation["status"] == "insufficient_data" and ranks == {}


def test_all_unknown_is_never_low():
    r = route(0, ("unknown", "unknown"), ("missing", "missing"))
    data = r.summary.as_dict()
    assert data["average_risk_score"] is None and data["max_risk_level"] is None
    assert data["risk_miles"]["low"] == 0 and data["risk_miles"]["unknown"] == 100


def test_no_travel_with_incomplete_data_has_both_reasons():
    r = route(0, ("no_travel", "low"), ("incomplete", "ok"))
    assert [reason["code"] for reason in r.reasons()] == [
        "NO_TRAVEL_CONDITION",
        "INSUFFICIENT_WEATHER_DATA",
    ]
    assert rank_routes((r,))[0]["status"] == "no_eligible_route"


def test_mixed_no_travel_and_unknown_status():
    routes = (
        route(0, ("no_travel", "low")),
        route(1, ("unknown", "low"), ("missing", "ok")),
    )
    assert rank_routes(routes)[0]["status"] == "insufficient_data"
    assert rank_routes(())[0]["status"] == "no_routes"


def test_only_eligible_route_and_deterministic_provider_order():
    routes = (route(2), route(0), route(1, ("no_travel", "low")))
    for order in permutations(routes):
        recommendation, ranks = rank_routes(order)
        assert recommendation["route_id"] == "route-0"
        assert recommendation["deciding_criterion"] == "tie_break"
        assert recommendation["comparison"] is None
        assert ranks == {"route-0": 1, "route-2": 2}
    recommendation, _ = rank_routes((routes[0], routes[2]))
    assert recommendation["deciding_criterion"] == "only_eligible_route"


@pytest.mark.parametrize(
    ("a", "b", "criterion"),
    [
        (route(0), route(1, ("severe", "low")), "severe_miles"),
        (route(0), route(1, ("high", "low")), "high_miles"),
        (route(0), route(1, ("moderate", "low")), "average_risk"),
        (route(0, duration=3599), route(1), "duration"),
    ],
)
def test_first_differing_criterion_is_explained(a, b, criterion):
    recommendation, _ = rank_routes((b, a))
    assert recommendation["route_id"] == a.id
    assert recommendation["deciding_criterion"] == criterion
    assert (
        recommendation["comparison"]["recommended_value"]
        < recommendation["comparison"]["runner_up_value"]
    )


def test_near_equal_unrounded_risk_beats_duration():
    a = route(0, ("severe", "low"), duration=100, length=100.0000000001)
    b = route(1, ("severe", "low"), duration=100000, length=100)
    assert rank_routes((a, b))[0]["route_id"] == b.id


def test_shorter_distance_precedes_provider_index_on_assignment_tie():
    assert (
        rank_routes((route(0, length=100.1), route(1, length=100)))[0]["route_id"]
        == "route-1"
    )
