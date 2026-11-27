"""Deployment guardrails use synthetic providers and process-local state only."""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from django.core.cache import caches
from rest_framework.test import APIClient

from apps.routing.tomtom import ProviderQuotaExhausted
from config.environment import load_environment


@pytest.fixture(autouse=True)
def isolated_state():
    for alias in ("default", "provider_limits", "weather"):
        caches[alias].clear()
    yield
    for alias in ("default", "provider_limits", "weather"):
        caches[alias].clear()


def test_vercel_never_reads_a_local_environment_file(monkeypatch):
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings")
    monkeypatch.setenv("VERCEL", "1")
    inspected = []
    with monkeypatch.context() as scoped:
        scoped.setattr("pathlib.Path.exists", lambda path: inspected.append(path))
        load_environment()
    assert inspected == []


def test_daily_reservations_are_atomic_and_reset_at_utc_midnight():
    from config.provider_limits import reserve_daily

    caches["provider_limits"].clear()
    now = datetime(2026, 11, 27, 23, 59, tzinfo=UTC)

    def reserve(_):
        try:
            reserve_daily("test-provider", 1, 5, now=now)
            return True
        except ProviderQuotaExhausted:
            return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(reserve, range(20))) == 5
    with pytest.raises(ProviderQuotaExhausted) as caught:
        reserve_daily("test-provider", 1, 5, now=now)
    assert caught.value.retry_after == 60
    reserve_daily("test-provider", 5, 5, now=now + timedelta(minutes=1))


@pytest.mark.parametrize(
    "endpoint,provider_name",
    [("/api/v1/places?q=Chicago", "GEOCODING")],
)
def test_exhausted_search_daily_guard_returns_typed_no_store_error(
    monkeypatch, endpoint, provider_name
):
    from apps.routing.http import TomTomHTTP
    from config.provider_limits import reserve_daily

    caches["provider_limits"].clear()
    caches["default"].clear()
    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-1 FT-5")
    monkeypatch.setenv("TOMTOM_API_KEY", "synthetic-placeholder")
    monkeypatch.setenv("TOMTOM_SEARCH_DAILY_LIMIT", "1")
    reserve_daily("tomtom-search", 1, 1)
    monkeypatch.setattr(
        "apps.routing.http.build_opener",
        lambda *_: pytest.fail("Exhausted guard dispatched a request"),
    )
    response = APIClient().get(endpoint)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == f"{provider_name}_QUOTA_EXHAUSTED"
    assert response["Cache-Control"] == "no-store"
    assert int(response["Retry-After"]) > 0
    assert "synthetic-placeholder" not in response.content.decode()
    with pytest.raises(ProviderQuotaExhausted):
        TomTomHTTP("synthetic-placeholder").get("/search/2/search/Chicago.json", ())


def test_weather_cache_reuses_exact_points_but_never_failures(monkeypatch):
    from apps.analysis.assessment import SampleWeather
    from apps.weather.provider import OpenMeteo, WeatherBudget

    caches["weather"].clear()
    monkeypatch.setenv("WEATHER_CACHE_ENABLED", "1")
    start = datetime(2026, 11, 27, tzinfo=UTC)
    end = start + timedelta(hours=2)
    points = ((-87.6298, 41.8781),)
    expected = SampleWeather().get_hourly(points, start, end, 100)
    calls = []

    def normalize(payload, chunk, **kwargs):
        return {point: expected[points[0]] for point in chunk}

    class Transport:
        def get(self, params, deadline):
            calls.append(params)
            return {}

    monkeypatch.setattr("apps.weather.provider.normalize_batch", normalize)
    provider = OpenMeteo(Transport(), WeatherBudget(50, 12, 1000, 30))
    for _ in range(2):
        assert (
            provider.get_hourly(points, start, end, time.monotonic() + 30) == expected
        )
    assert len(calls) == 1
    provider.get_hourly(points, start, end + timedelta(hours=1), time.monotonic() + 30)
    provider.get_hourly(((-87.6298001, 41.8781),), start, end, time.monotonic() + 30)
    assert len(calls) == 3

    class Exhausted:
        def get(self, *args):
            calls.append(())
            raise ProviderQuotaExhausted()

    caches["weather"].clear()
    provider = OpenMeteo(Exhausted(), WeatherBudget(50, 12, 1000, 30))
    for _ in range(2):
        result = provider.get_hourly(points, start, end, time.monotonic() + 30)
        assert result[points[0]].failure == "QUOTA_EXHAUSTED"
    assert len(calls) == 5


def test_routing_daily_guard_returns_routing_quota_without_network(monkeypatch):
    from apps.api.preview import RoutePreviewView
    from config.provider_limits import reserve_daily

    now = datetime(2026, 11, 27, tzinfo=UTC)
    monkeypatch.setattr(RoutePreviewView, "now", staticmethod(lambda: now))
    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-1 FT-5")
    monkeypatch.setenv("TOMTOM_API_KEY", "synthetic-placeholder")
    monkeypatch.setenv("TOMTOM_ROUTING_DAILY_LIMIT", "1")
    reserve_daily("tomtom-routing", 1, 1)
    monkeypatch.setattr(
        "apps.routing.http.build_opener",
        lambda *_: pytest.fail("Exhausted routing guard dispatched"),
    )
    response = APIClient().post(
        "/api/v1/route-previews",
        {
            "origin": {"label": "Chicago", "coordinates": [-87.6298, 41.8781]},
            "destination": {"label": "Detroit", "coordinates": [-83.0458, 42.3314]},
            "departure_time": now.isoformat(),
            "load_weight_lb": 0,
            "checkpoint_interval_miles": 50,
        },
        format="json",
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ROUTING_QUOTA_EXHAUSTED"


@pytest.mark.parametrize("status", [401, 402, 403, 451])
def test_access_rejection_stops_subsequent_tomtom_calls(monkeypatch, caplog, status):
    from urllib.error import HTTPError

    from apps.routing.http import TomTomHTTP
    from apps.routing.tomtom import ProviderUnavailable

    monkeypatch.setenv("PROVIDER_MODE", "live")
    attempts = []

    class Opener:
        def open(self, *args, **kwargs):
            attempts.append(1)
            raise HTTPError("https://private.invalid/key", status, "private", {}, None)

    monkeypatch.setattr("apps.routing.http.build_opener", lambda *_: Opener())
    for _ in range(2):
        with pytest.raises(ProviderUnavailable) as caught:
            TomTomHTTP("synthetic-placeholder").get("/search/2/search/Chicago.json", ())
        assert "private" not in str(caught.value)
    assert len(attempts) == 1
    assert "tomtom_access_rejected" in caplog.text
    assert "private" not in caplog.text and "synthetic-placeholder" not in caplog.text


def test_weather_daily_units_include_locations_days_and_attempts(monkeypatch):
    from apps.weather.http import WeatherHTTP
    from config.provider_limits import reserve_daily

    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("WEATHER_DAILY_UNIT_LIMIT", "5")
    reserve_daily("open-meteo", 2, 5)
    monkeypatch.setattr(
        "apps.weather.http.http.client.HTTPSConnection",
        lambda *_args, **_kwargs: pytest.fail("Weather guard dispatched"),
    )
    with pytest.raises(ProviderQuotaExhausted):
        WeatherHTTP().get(
            (
                ("latitude", "41,42"),
                ("start_hour", "2026-11-27T00:00"),
                ("end_hour", "2026-11-28T00:00"),
            ),
            time.monotonic() + 30,
        )


@pytest.mark.parametrize("value", ["0", "-1", "101", "invalid"])
def test_invalid_daily_config_fails_closed(monkeypatch, value):
    from apps.routing.tomtom import ProviderNotConfigured
    from config.provider_limits import configured_limit

    monkeypatch.setenv("TOMTOM_SEARCH_DAILY_LIMIT", value)
    with pytest.raises(ProviderNotConfigured):
        configured_limit("TOMTOM_SEARCH_DAILY_LIMIT", 100)


def test_weather_cache_expires_after_thirty_minutes(monkeypatch):
    from apps.weather.forecast import Forecast
    from config.weather_cache import WeatherCache

    now = [10000.0]
    monkeypatch.setattr("django.core.cache.backends.base.time.time", lambda: now[0])
    start = datetime(2026, 11, 27, tzinfo=UTC)
    store = WeatherCache()
    store.set((1, 2), start, start, Forecast({}))
    assert store.get((1, 2), start, start) == Forecast({})
    now[0] += 1801
    assert store.get((1, 2), start, start) is None


def test_identical_tomtom_requests_are_never_cached(monkeypatch):
    import io

    from apps.routing.http import TomTomHTTP

    monkeypatch.setenv("PROVIDER_MODE", "live")
    attempts = []

    class Opener:
        def open(self, *args, **kwargs):
            attempts.append(1)
            return io.BytesIO(b'{"results":[]}')

    monkeypatch.setattr("apps.routing.http.build_opener", lambda *_: Opener())
    for _ in range(2):
        assert TomTomHTTP("synthetic-placeholder").get(
            "/search/2/search/Chicago.json", ()
        ) == {"results": []}
    assert len(attempts) == 2


def test_hosted_response_overflow_is_a_typed_failure_not_platform_500(monkeypatch):
    from apps.analysis.deadline import AnalysisDeadline
    from apps.api.responses import deadline_response
    from apps.routing.tomtom import ProviderBadResponse

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr("apps.api.responses.HOSTED_MAX_RESPONSE_BYTES", 100)
    with pytest.raises(ProviderBadResponse):
        deadline_response(
            {"payload": "x" * 100}, AnalysisDeadline(time.monotonic() + 30)
        )
    assert (
        deadline_response(
            {"status": "ok"}, AnalysisDeadline(time.monotonic() + 30)
        ).status_code
        == 200
    )
