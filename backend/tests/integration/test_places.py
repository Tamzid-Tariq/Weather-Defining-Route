"""Registered places acceptance target: HTTP boundary through the real adapter."""

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.geocoding.tomtom import TomTomGeocoding
from apps.routing.tomtom import ProviderBadResponse, ProviderQuotaExhausted


@pytest.fixture(autouse=True)
def isolated_search(monkeypatch):
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    cache.clear()


def test_places_boundary_encodes_query_and_preserves_selected_coordinates(monkeypatch):
    calls = []

    class Transport:
        def get(self, path, params):
            calls.append((path, params))
            return {
                "results": [
                    {
                        "id": "synthetic-address",
                        "address": {"freeformAddress": " Example destination "},
                        "position": {"lon": -83.0458, "lat": 42.3314},
                    }
                ]
            }

    monkeypatch.setattr(
        "apps.api.preview.providers",
        lambda: ("mock", TomTomGeocoding(Transport()), None),
    )
    response = APIClient().get(
        "/api/v1/places", {"q": "  Main / Street?  ", "limit": "1"}
    )
    assert response.status_code == 200
    assert response.json() == {
        "places": [
            {
                "id": "synthetic-address",
                "label": "Example destination",
                "coordinates": [-83.0458, 42.3314],
            }
        ]
    }
    assert calls == [
        ("/search/2/search/Main%20%2F%20Street%3F.json", (("limit", "1"),))
    ]
    assert response["Cache-Control"] == "no-store"
    assert response["X-Provider-Mode"] == "mock"


@pytest.mark.parametrize(
    "query", ["", "q=ab", "q=abc&limit=0", "q=abc&limit=1&limit=2"]
)
def test_invalid_search_never_constructs_a_provider(monkeypatch, query):
    def forbidden():
        raise AssertionError("Invalid search reached a provider.")

    monkeypatch.setattr("apps.api.preview.providers", forbidden)
    response = APIClient().get("/api/v1/places?" + query)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["request_id"]


@pytest.mark.parametrize(
    ("failure", "status", "code"),
    [
        (ProviderBadResponse("private provider body"), 502, "GEOCODING_PROVIDER_ERROR"),
        (
            ProviderQuotaExhausted("private provider body", retry_after=45),
            503,
            "GEOCODING_QUOTA_EXHAUSTED",
        ),
    ],
)
def test_search_provider_failure_is_typed_and_never_sample_success(
    monkeypatch, failure, status, code
):
    class Search:
        def search(self, query, limit):
            raise failure

    monkeypatch.setattr("apps.api.preview.providers", lambda: ("live", Search(), None))
    response = APIClient().get("/api/v1/places?q=Detroit")
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert response.json()["request_id"]
    assert "private" not in response.content.decode()
    assert "places" not in response.json()
    if status == 503:
        assert response["Retry-After"] == "45"


def test_no_matches_is_empty_success_with_explicit_mock_mode():
    response = APIClient().get("/api/v1/places?q=No-such-sample")
    assert response.status_code == 200
    assert response.json() == {"places": []}
    assert response["X-Provider-Mode"] == "mock"
