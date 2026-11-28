"""Offline slow-routing and request-correlated diagnostic regressions."""

import io
import json
import logging
from datetime import UTC, datetime
from types import SimpleNamespace
from urllib.error import HTTPError, URLError

import pytest
from django.core.cache import caches
from rest_framework.test import APIClient

from apps.api.analysis import RouteAnalysisView
from apps.api.preview import RoutePreviewView
from apps.geocoding.tomtom import TomTomGeocoding
from apps.routing.http import TomTomHTTP, routing_deadline
from apps.routing.tomtom import ProviderTimeout, TomTomRouting

NOW = datetime(2026, 11, 29, 12, tzinfo=UTC)
TRIP = {
    "origin": {"label": "Private origin", "coordinates": [-87.6298, 41.8781]},
    "destination": {"label": "Private destination", "coordinates": [-83.0458, 42.3314]},
    "departure_time": NOW.isoformat(),
    "load_weight_lb": 0,
    "checkpoint_interval_miles": 50,
}
ROUTE_BODY = json.dumps(
    {
        "routes": [
            {
                "summary": {"lengthInMeters": 390000, "travelTimeInSeconds": 18000},
                "legs": [
                    {
                        "points": [
                            {"longitude": -87.6298, "latitude": 41.8781},
                            {"longitude": -83.0458, "latitude": 42.3314},
                        ]
                    }
                ],
            }
        ]
    }
).encode()
ENDPOINTS = ["/api/v1/route-previews", "/api/v1/route-analyses", "/api/v1/places"]


@pytest.fixture(autouse=True)
def isolated_request(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.setattr(RoutePreviewView, "now", staticmethod(lambda: NOW))
    monkeypatch.setattr(RouteAnalysisView, "now", staticmethod(lambda: NOW))
    transport = TomTomHTTP("synthetic-placeholder")

    def providers():
        return "mock", TomTomGeocoding(transport), TomTomRouting(transport)

    monkeypatch.setattr("apps.api.preview.providers", providers)
    monkeypatch.setattr("apps.api.analysis.providers", providers)
    for alias in ("default", "provider_limits", "weather"):
        caches[alias].clear()
    yield
    for alias in ("default", "provider_limits", "weather"):
        caches[alias].clear()


def send(endpoint):
    client = APIClient()
    if endpoint == "/api/v1/places":
        return client.get(endpoint, {"q": "Private query"})
    return client.post(endpoint, TRIP, format="json")


def fake_opener(monkeypatch, *, delay=0, body=ROUTE_BODY, failure=None):
    clock = [100.0]
    attempts = []
    reply = io.BytesIO(body)

    class Opener:
        def open(self, request, timeout):
            attempts.append(timeout)
            clock[0] += min(delay, timeout)
            if delay >= timeout:
                raise TimeoutError("private-provider-detail")
            if failure is not None:
                raise failure
            return reply

    monkeypatch.setattr("apps.routing.http.time.monotonic", lambda: clock[0])
    monkeypatch.setattr("apps.routing.http.build_opener", lambda *_: Opener())
    return clock, attempts, reply


@pytest.mark.parametrize("endpoint", ENDPOINTS[:2])
def test_twelve_second_routing_completes_through_real_api(monkeypatch, endpoint):
    _, attempts, reply = fake_opener(monkeypatch, delay=12)
    response = send(endpoint)
    assert response.status_code == 200
    assert len(response.json()["routes"]) == 1
    assert response.json()["routes"][0]["geometry"]["coordinates"] == [
        TRIP["origin"]["coordinates"],
        TRIP["destination"]["coordinates"],
    ]
    assert attempts == [20]
    assert reply.closed


@pytest.mark.parametrize("remaining,expected", [(28, 20), (5, 5), (0, None)])
def test_routing_timeout_clips_to_deadline_without_retry(
    monkeypatch, remaining, expected
):
    clock, attempts, _ = fake_opener(monkeypatch, delay=25)
    with routing_deadline(100 + remaining), pytest.raises(ProviderTimeout):
        TomTomHTTP("synthetic-placeholder").get(
            "/routing/1/calculateRoute/0,0:1,1/json", ()
        )
    assert attempts == ([] if expected is None else [expected])
    assert clock[0] <= 100 + remaining


def test_trickling_body_does_not_restart_twenty_second_routing_budget(monkeypatch):
    clock = [100.0]
    attempts, socket_timeouts, reads = [], [], []

    class Reply(io.BytesIO):
        fp = SimpleNamespace(
            raw=SimpleNamespace(
                _sock=SimpleNamespace(settimeout=socket_timeouts.append)
            )
        )

        def read1(self, size=-1):
            reads.append(1)
            if socket_timeouts[-1] < 3:
                clock[0] += socket_timeouts[-1]
                raise TimeoutError("private-provider-detail")
            clock[0] += 3
            return b" "

    reply = Reply()

    class Opener:
        def open(self, request, timeout):
            attempts.append(timeout)
            clock[0] += 12
            return reply

    monkeypatch.setattr("apps.routing.http.time.monotonic", lambda: clock[0])
    monkeypatch.setattr("apps.routing.http.build_opener", lambda *_: Opener())
    with routing_deadline(128), pytest.raises(ProviderTimeout):
        TomTomHTTP("synthetic-placeholder").get(
            "/routing/1/calculateRoute/0,0:1,1/json", ()
        )
    assert attempts == [20]
    assert socket_timeouts == [8, 5, 2]
    assert len(reads) == 3
    assert clock[0] == 120
    assert reply.closed


def test_search_retains_eight_second_timeout(monkeypatch):
    _, attempts, _ = fake_opener(monkeypatch, delay=12)
    response = send("/api/v1/places")
    assert response.status_code == 502
    assert attempts == [8]


@pytest.mark.parametrize("endpoint", ENDPOINTS[:2])
def test_twenty_second_routing_timeout_is_correlated(monkeypatch, caplog, endpoint):
    caplog.set_level(logging.WARNING, logger="apps.api.preview")
    clock, attempts, _ = fake_opener(monkeypatch, delay=25)
    response = send(endpoint)
    assert_diagnostic(caplog, response, "timeout", 20000)
    assert attempts == [20]
    assert clock[0] == 120


def assert_diagnostic(caplog, response, category, elapsed_ms, status="none"):
    assert response.status_code == 502
    assert response["Cache-Control"] == "no-store"
    data = response.json()
    assert set(data) == {"error", "request_id"}
    assert set(data["error"]) == {"code", "message"}
    logs = [r for r in caplog.records if r.msg.startswith("provider_request_failed ")]
    assert len(logs) == 1
    message = logs[0].getMessage()
    assert f"request_id={data['request_id']} " in message
    assert f"category={category} " in message
    assert f"elapsed_ms={elapsed_ms} " in message
    assert f"upstream_status={status}" in message
    assert logs[0].exc_info is None
    for private in (
        "synthetic-placeholder",
        "private-provider-detail",
        "private.invalid",
        "Private query",
        "Private origin",
        "Private destination",
        "41.8781",
    ):
        assert private not in caplog.text
        assert private not in response.content.decode()


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize(
    "failure,body,category,status",
    [
        (TimeoutError("private-provider-detail"), b"{}", "timeout", "none"),
        (URLError("private-provider-detail"), b"{}", "unavailable", "none"),
        (
            HTTPError(
                "https://private.invalid", 400, "private-provider-detail", {}, None
            ),
            b"{}",
            "http_error",
            "400",
        ),
        (None, b"private-provider-detail", "invalid_response", "none"),
        (None, b"{}", "invalid_response", "none"),
    ],
)
def test_failures_log_only_safe_correlated_metadata(
    monkeypatch, caplog, endpoint, failure, body, category, status
):
    caplog.set_level(logging.WARNING, logger="apps.api.preview")
    _, attempts, _ = fake_opener(monkeypatch, delay=1.25, body=body, failure=failure)
    response = send(endpoint)
    assert_diagnostic(caplog, response, category, 1250, status)
    assert len(attempts) == 1


@pytest.mark.parametrize("status", [401, 402, 403, 451])
def test_rejected_access_and_latched_failure_are_correlated_without_retry(
    monkeypatch, caplog, status
):
    monkeypatch.setenv("PROVIDER_MODE", "live")
    caplog.set_level(logging.WARNING, logger="apps.api.preview")
    _, attempts, _ = fake_opener(
        monkeypatch,
        delay=1.25,
        failure=HTTPError(
            "https://private.invalid", status, "private-provider-detail", {}, None
        ),
    )
    first = send("/api/v1/places")
    assert_diagnostic(caplog, first, "access_rejected", 1250, str(status))
    caplog.clear()
    second = send("/api/v1/places")
    assert_diagnostic(caplog, second, "access_rejected", 0)
    assert first.json()["request_id"] != second.json()["request_id"]
    assert attempts == [8]


def test_hosted_payload_limit_has_its_own_safe_diagnostic(monkeypatch, caplog):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setattr("apps.api.responses.HOSTED_MAX_RESPONSE_BYTES", 100)
    caplog.set_level(logging.WARNING, logger="apps.api.preview")
    fake_opener(monkeypatch, delay=1.25)
    response = send("/api/v1/route-analyses")
    assert_diagnostic(caplog, response, "hosted_response_limit", 1250)


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_provider_payload_limit_has_its_own_safe_diagnostic(
    monkeypatch, caplog, endpoint
):
    monkeypatch.setattr("apps.routing.http.MAX_BODY_BYTES", 100)
    caplog.set_level(logging.WARNING, logger="apps.api.preview")
    _, attempts, reply = fake_opener(monkeypatch, delay=1.25, body=b"x" * 101)
    response = send(endpoint)
    assert_diagnostic(caplog, response, "provider_response_limit", 1250)
    assert len(attempts) == 1
    assert reply.closed
