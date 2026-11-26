import pytest

from apps.risk.models import SCORES, Level
from apps.risk.rules import apply_load_rules, classify_checkpoint, classify_wind


@pytest.mark.parametrize(
    ("wind", "load", "level", "rule"),
    [
        (40, 40000, "high", None),
        (40, 40001, "severe", "LR-3"),
        (34.9, 80000, "moderate", None),
        (44.9, 45000, "severe", "LR-3"),
        (50, 30000, "severe", None),
        (50, 30001, "no_travel", "LR-2"),
        (45, 35000, "no_travel", "LR-2"),
        (54.9, 10000, "severe", None),
        (55, 1, "no_travel", "LR-1"),
        (20, 80000, "low", None),
    ],
)
def test_strict_load_vectors(wind, load, level, rule):
    assert apply_load_rules(wind, classify_wind(wind), load) == (level, rule)


@pytest.mark.parametrize(
    ("weather", "level", "status", "minimum"),
    [
        ({"wind_mph": 40, "rain_in_hr": 0, "snow_in_hr": 0}, "severe", "ok", "severe"),
        (
            {"wind_mph": 20, "rain_in_hr": 0.6, "snow_in_hr": 0.2},
            "severe",
            "ok",
            "severe",
        ),
        (
            {"wind_mph": 30, "rain_in_hr": 0.05, "snow_in_hr": 0.4},
            "moderate",
            "ok",
            "moderate",
        ),
        (
            {"wind_mph": 10, "rain_in_hr": 0.30, "snow_in_hr": None},
            "unknown",
            "incomplete",
            "high",
        ),
        ({"wind_mph": 56}, "no_travel", "incomplete", "no_travel"),
        (None, "unknown", "missing", None),
        (
            {"wind_mph": float("nan"), "rain_in_hr": 0, "snow_in_hr": 0},
            "unknown",
            "incomplete",
            "low",
        ),
        (
            {"wind_mph": -1, "rain_in_hr": 0, "snow_in_hr": 0},
            "unknown",
            "incomplete",
            "low",
        ),
    ],
)
def test_complete_and_missing_vectors(weather, level, status, minimum):
    result = classify_checkpoint(weather, 42000)
    assert (result.level, result.data_status, result.min_level) == (
        level,
        status,
        minimum,
    )


def test_tied_drivers_and_load_rule_are_separate():
    result = classify_checkpoint(
        {"wind_mph": 40, "rain_in_hr": 0.6, "snow_in_hr": 2}, 42000
    )
    assert result.drivers == ("wind", "rain", "snow")
    assert result.load_rule_id == "LR-3"


def test_monotonic_complete_weather_and_load():
    for hazard, values in {
        "wind_mph": [0, 24.9, 25, 35, 45, 55, 80],
        "rain_in_hr": [0, 0.1, 0.25, 0.5, 1, 1.01],
        "snow_in_hr": [0, 0.5, 1, 2, 3, 3.01],
    }.items():
        for load in (0, 30000, 30001, 40000, 40001, 100000):
            scores = [
                SCORES[
                    classify_checkpoint(
                        {
                            "wind_mph": 0,
                            "rain_in_hr": 0,
                            "snow_in_hr": 0,
                            hazard: value,
                        },
                        load,
                    ).level
                ]
                for value in values
            ]
            assert scores == sorted(scores)
    for wind in (34.9, 35, 44.9, 45, 54.9, 55):
        scores = [
            SCORES[
                classify_checkpoint(
                    {"wind_mph": wind, "rain_in_hr": 0, "snow_in_hr": 0}, load
                ).level
            ]
            for load in (0, 30000, 30001, 40000, 40001, 100000)
        ]
        assert scores == sorted(scores)


@pytest.mark.parametrize("hazard", ["wind_mph", "rain_in_hr", "snow_in_hr"])
def test_removing_required_weather_never_yields_low(hazard):
    weather = {"wind_mph": 0, "rain_in_hr": 0, "snow_in_hr": 0}
    weather[hazard] = None
    assert classify_checkpoint(weather, 0).level == Level.UNKNOWN
