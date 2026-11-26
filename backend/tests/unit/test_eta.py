from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from apps.geo.eta import checkpoint_etas

DEPARTURE = datetime(2026, 11, 26, 23, 50, tzinfo=UTC)


def test_interpolates_nonuniform_progress_and_exact_endpoint():
    result = checkpoint_etas(
        (0, 25, 50, 75, 100), 100, 3600, DEPARTURE, [(0, 0), (50, 600), (100, 3600)]
    )
    assert result.method == "provider_profile"
    assert result.warnings == ()
    assert result.etas == tuple(
        DEPARTURE + timedelta(seconds=t) for t in [0, 300, 600, 2100, 3600]
    )
    assert result.etas[-1].day == 27


@pytest.mark.parametrize(
    "profile",
    [
        None,
        [],
        "bad",
        [(0, 0)],
        [(1, 0), (100, 3600)],
        [(0, 0), (99, 3600)],
        [(0, 0), (50, 2000), (40, 2100), (100, 3600)],
        [(0, 0), (50, 3000), (75, 2000), (100, 3600)],
        [(0, 0), (100, 3601)],
        [(0, 0), (50, float("nan")), (100, 3600)],
        [(0, 0), (True, 1), (100, 3600)],
        [None, (100, 3600)],
    ],
)
def test_malformed_or_absent_profile_falls_back_visibly(profile):
    result = checkpoint_etas((0, 25, 100), 100, 3600, DEPARTURE, profile)
    assert result.method == "distance_proportional"
    assert result.warnings == ("ETA_APPROXIMATED",)
    assert result.etas == tuple(
        DEPARTURE + timedelta(seconds=t) for t in [0, 900, 3600]
    )


def test_non_decreasing_elapsed_times_are_usable():
    result = checkpoint_etas(
        (0, 25, 50, 100), 100, 3600, DEPARTURE, [(0, 0), (50, 0), (100, 3600)]
    )
    assert result.etas[0] == result.etas[1] == result.etas[2]
    assert result.warnings == ()


def test_dst_uses_absolute_elapsed_time_and_returns_utc():
    departure = datetime(
        2026, 11, 1, 1, 30, tzinfo=ZoneInfo("America/New_York"), fold=0
    )
    result = checkpoint_etas((0, 50, 100), 100, 7200, departure)
    assert result.etas == tuple(
        datetime(2026, 11, 1, hour, 30, tzinfo=UTC) for hour in (5, 6, 7)
    )


@pytest.mark.parametrize(
    "offsets", [(0,), (1, 100), (0, 101), (0, 50, 40, 100), (0, float("nan"), 100)]
)
def test_invalid_checkpoint_sequence_is_not_an_eta_fallback(offsets):
    with pytest.raises(ValueError):
        checkpoint_etas(offsets, 100, 3600, DEPARTURE)


@pytest.mark.parametrize("duration", [0, -1, True, float("inf"), 3.5])
def test_invalid_duration_rejected(duration):
    with pytest.raises(ValueError):
        checkpoint_etas((0, 100), 100, duration, DEPARTURE)


def test_naive_departure_rejected():
    with pytest.raises(ValueError):
        checkpoint_etas((0, 100), 100, 3600, DEPARTURE.replace(tzinfo=None))


def test_oversized_profile_value_uses_explicit_fallback():
    result = checkpoint_etas(
        (0, 50, 100), 100, 3600, DEPARTURE, [(0, 0), (50, 10**500), (100, 3600)]
    )
    assert result.method == "distance_proportional"
    assert result.warnings == ("ETA_APPROXIMATED",)
