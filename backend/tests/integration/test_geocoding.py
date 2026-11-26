import pytest

from apps.geocoding.tomtom import TomTomGeocoding
from apps.routing.tomtom import ProviderBadResponse


class Transport:
    def __init__(self, payload):
        self.payload, self.calls = payload, []

    def get(self, path, params):
        self.calls.append((path, params))
        return self.payload


def test_normalized_places_and_encoded_query():
    transport = Transport(
        {
            "results": [
                {
                    "id": "place-1",
                    "address": {"freeformAddress": "  Example address "},
                    "position": {"lon": -87, "lat": 42},
                }
            ]
        }
    )
    places = TomTomGeocoding(transport).search("Main / Street?", 5)
    assert places[0].coordinates == (-87, 42)
    assert places[0].label == "Example address"
    assert transport.calls == [
        ("/search/2/search/Main%20%2F%20Street%3F.json", (("limit", "5"),))
    ]


@pytest.mark.parametrize("payload", [{"results": []}, {"results": [], "additional": 1}])
def test_zero_results_is_valid(payload):
    assert TomTomGeocoding(Transport(payload)).search("abc", 5) == []


@pytest.mark.parametrize(
    "payload",
    [None, {}, {"results": None}, {"results": [None]}, {"results": [{"id": "x"}]}],
)
def test_bad_response_is_not_empty_success(payload):
    with pytest.raises(ProviderBadResponse):
        TomTomGeocoding(Transport(payload)).search("abc", 5)
