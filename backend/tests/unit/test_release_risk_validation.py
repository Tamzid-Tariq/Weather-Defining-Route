"""Release boundary cases: invalid inputs cannot enter risk summaries or ranking."""

from decimal import Decimal
from fractions import Fraction

import pytest

from apps.risk.rules import classify_checkpoint, classify_rain
from apps.risk.summary import (
    RankedRoute,
    attribute_zones,
    canonical,
    rank_routes,
    summarize_route,
)


@pytest.mark.parametrize("cargo", [-1, 100001, True, 0.5, "100"])
def test_classifier_rejects_invalid_cargo_even_with_complete_weather(cargo):
    with pytest.raises(ValueError, match="Cargo must"):
        classify_checkpoint({"wind_mph": 0, "rain_in_hr": 0, "snow_in_hr": 0}, cargo)


@pytest.mark.parametrize("distance", [float("nan"), float("inf"), float("-inf")])
def test_nonfinite_distance_cannot_enter_exact_summary_arithmetic(distance):
    with pytest.raises(ValueError, match="Distance must be finite"):
        canonical(distance)


@pytest.mark.parametrize("offsets", [(), (0,), (1, 2), (0, 0), (0, 2, 1)])
def test_centered_zones_require_ordered_origin_and_destination(offsets):
    with pytest.raises(ValueError, match="strictly increase"):
        attribute_zones(offsets)


def test_summary_rejects_missing_checkpoint_classification():
    risk = classify_checkpoint({"wind_mph": 0, "rain_in_hr": 0, "snow_in_hr": 0}, 0)
    with pytest.raises(ValueError, match="Every checkpoint"):
        summarize_route((0, 100), (risk,))


@pytest.mark.parametrize("same_id,same_index", [(True, False), (False, True)])
def test_ranking_rejects_ambiguous_identity_or_provider_order(same_id, same_index):
    risk = classify_checkpoint({"wind_mph": 0, "rain_in_hr": 0, "snow_in_hr": 0}, 0)
    summary = summarize_route((0, 100), (risk, risk))
    routes = (
        RankedRoute("first", 0, 100, summary, (risk, risk)),
        RankedRoute(
            "first" if same_id else "second",
            0 if same_index else 1,
            100,
            summary,
            (risk, risk),
        ),
    )
    with pytest.raises(ValueError, match="must be unique"):
        rank_routes(routes)


@pytest.mark.parametrize("value", [Decimal("sNaN"), Fraction(10**400)])
def test_unrepresentable_exact_weather_is_missing_instead_of_low(value):
    assert classify_rain(value) is None
