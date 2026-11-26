import pytest
from rest_framework.test import APIClient

from apps.risk.rules import classify_rain, classify_snow, classify_wind, rules_metadata


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, "low"),
        (24.9, "low"),
        (25, "moderate"),
        (34.9, "moderate"),
        (35, "high"),
        (44.9, "high"),
        (45, "severe"),
        (54.9, "severe"),
        (55, "no_travel"),
        (80, "no_travel"),
    ],
)
def test_wind_boundaries(value, expected):
    assert classify_wind(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, "low"),
        (0.099, "low"),
        (0.1, "moderate"),
        (0.249, "moderate"),
        (0.25, "high"),
        (0.499, "high"),
        (0.5, "severe"),
        (1, "severe"),
        (1.001, "no_travel"),
    ],
)
def test_rain_boundaries(value, expected):
    assert classify_rain(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0.49, "low"),
        (0.5, "moderate"),
        (0.99, "moderate"),
        (1, "high"),
        (1.99, "high"),
        (2, "severe"),
        (3, "severe"),
        (3.01, "no_travel"),
    ],
)
def test_snow_boundaries(value, expected):
    assert classify_snow(value) == expected


@pytest.mark.parametrize(
    "invalid", [None, True, False, "0", -1, float("nan"), float("inf"), 10**500]
)
def test_invalid_values_never_low(invalid):
    assert classify_wind(invalid) is None
    assert classify_rain(invalid) is None
    assert classify_snow(invalid) is None


def test_metadata_endpoint_has_exact_boundaries_without_provider_calls(monkeypatch):
    monkeypatch.setattr(
        "apps.analysis.providers.providers", lambda: pytest.fail("Provider access")
    )
    response = APIClient().get("/api/v1/risk-rules")
    assert response.status_code == 200 and response.json() == rules_metadata()
    rain = response.json()["thresholds"]["rain"]
    assert rain[-2]["max"] == 1 and rain[-2]["max_inclusive"] is True
    assert rain[-1]["min"] == 1 and rain[-1]["min_inclusive"] is False
