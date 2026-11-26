import copy
import time
from datetime import UTC, datetime, timedelta

import pytest

from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
)
from apps.weather.forecast import align_weather, normalize_forecast, required_window
from apps.weather.provider import OpenMeteo, WeatherBudget, WeatherBudgetExceeded

START = datetime(2026, 11, 26, 10, tzinfo=UTC)


def payload():
    return {
        "utc_offset_seconds": 0,
        "hourly_units": {
            "wind_speed_10m": "mp/h",
            "rain": "mm",
            "showers": "mm",
            "snowfall": "cm",
        },
        "hourly": {
            "time": [(START + timedelta(hours=i)).isoformat() for i in range(3)],
            "wind_speed_10m": [10, 20, 30],
            "rain": [0, 2.54, 5.08],
            "showers": [0, 2.54, 0],
            "snowfall": [0, 2.54, 5.08],
        },
    }


def test_units_rain_components_and_eta_alignment():
    forecast = normalize_forecast(payload())
    result = align_weather(forecast, START)
    assert result["weather"] == {
        "wind_mph": 10,
        "rain_in_hr": pytest.approx(0.2),
        "snow_in_hr": 1,
    }
    assert result["weather_timestamps"]["wind"] == "2026-11-26T10:00:00Z"
    assert result["weather_timestamps"]["rain"] == "2026-11-26T11:00:00Z"
    assert (
        align_weather(forecast, START + timedelta(minutes=30))["weather"]["wind_mph"]
        == 20
    )
    assert (
        align_weather(forecast, START + timedelta(minutes=29, seconds=59))["weather"][
            "wind_mph"
        ]
        == 10
    )


def test_actual_inch_snow_units_are_not_converted_as_cm():
    raw = payload()
    raw["hourly_units"]["snowfall"] = "inch"
    assert (
        align_weather(normalize_forecast(raw), START)["weather"]["snow_in_hr"] == 2.54
    )


@pytest.mark.parametrize("value", [None, -1, True, "0", float("nan"), float("inf")])
def test_invalid_value_and_missing_component_never_zero(value):
    raw = payload()
    raw["hourly"]["showers"][1] = value
    result = align_weather(normalize_forecast(raw), START)
    assert result["weather"]["rain_in_hr"] is None
    assert result["missing_reasons"]["rain"] is not None
    assert result["weather_timestamps"]["rain"] is None


def test_unknown_units_and_timestamp_holes_are_not_clamped():
    raw = payload()
    raw["hourly_units"]["snowfall"] = "unknown"
    assert (
        align_weather(normalize_forecast(raw), START)["weather"]["snow_in_hr"] is None
    )
    for values in raw["hourly"].values():
        del values[1]
    result = align_weather(normalize_forecast(raw), START)
    assert result["missing_reasons"]["rain"] == "NOT_RETURNED"
    result = align_weather(normalize_forecast(raw), START + timedelta(hours=3))
    assert set(result["missing_reasons"].values()) == {"BEYOND_FORECAST_HORIZON"}


def test_required_window_covers_48_hours_or_later_arrival_with_padding():
    assert required_window(
        START + timedelta(minutes=20), (START + timedelta(hours=70, minutes=20),)
    ) == (START, START + timedelta(hours=71))
    assert required_window(START, ()) == (START, START + timedelta(hours=49))


class Transport:
    def __init__(self, failure=None):
        self.calls = []
        self.failure = failure

    def get(self, params, deadline):
        self.calls.append(params)
        if self.failure:
            failure, self.failure = self.failure, None
            raise failure
        count = len(dict(params)["latitude"].split(","))
        return [copy.deepcopy(payload()) for _ in range(count)]


def test_exact_coordinate_dedup_batching_and_order():
    transport = Transport()
    provider = OpenMeteo(transport, WeatherBudget(2, 4, 100, 30))
    points = ((1, 2), (1, 2), (1.0000000001, 2), (3, 4))
    result = provider.get_hourly(
        points, START, START + timedelta(hours=2), time.monotonic() + 30
    )
    assert list(result) == [points[0], points[2], points[3]]
    assert len(transport.calls) == 2
    assert dict(transport.calls[0])["longitude"] == "1,1.0000000001"


@pytest.mark.parametrize(
    "budget", [WeatherBudget(1, 1, 100, 30), WeatherBudget(10, 10, 1, 30)]
)
def test_preflight_failure_makes_no_network_request(budget):
    transport = Transport()
    with pytest.raises(WeatherBudgetExceeded):
        OpenMeteo(transport, budget).get_hourly(
            ((1, 2), (3, 4)), START, START + timedelta(hours=49), time.monotonic() + 30
        )
    assert transport.calls == []


@pytest.mark.parametrize(
    ("error", "calls", "reason"),
    [
        (ProviderTimeout(), 2, None),
        (ProviderBadResponse(), 1, "PROVIDER_ERROR"),
        (ProviderQuotaExhausted(), 1, "QUOTA_EXHAUSTED"),
    ],
)
def test_bounded_retry_no_4xx_retry_and_quota_stop(error, calls, reason):
    transport = Transport(error)
    result = OpenMeteo(transport, WeatherBudget(2, 4, 100, 30)).get_hourly(
        ((1, 2),), START, START + timedelta(hours=2), time.monotonic() + 30
    )
    assert len(transport.calls) == calls
    assert result[(1, 2)].failure == reason


def test_deadline_prevents_new_dispatch():
    transport = Transport()
    result = OpenMeteo(transport, WeatherBudget(2, 4, 100, 30)).get_hourly(
        ((1, 2),), START, START + timedelta(hours=2), 0
    )
    assert transport.calls == [] and result[(1, 2)].failure == "PROVIDER_ERROR"
