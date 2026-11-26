from dataclasses import dataclass
from typing import Protocol
from urllib.parse import quote

from apps.geo.geometry import Coord, InvalidGeometry, coordinate
from apps.routing.tomtom import JsonTransport, ProviderBadResponse


@dataclass(frozen=True)
class Place:
    id: str
    label: str
    coordinates: Coord


class GeocodingProvider(Protocol):
    def search(self, query: str, limit: int) -> list[Place]: ...


class TomTomGeocoding:
    def __init__(self, transport: JsonTransport):
        self.transport = transport

    def search(self, query: str, limit: int) -> list[Place]:
        payload = self.transport.get(
            f"/search/2/search/{quote(query, safe='')}.json", (("limit", str(limit)),)
        )
        try:
            if (
                not isinstance(payload, dict)
                or not isinstance(payload.get("results"), list)
                or len(payload["results"]) > limit
            ):
                raise ProviderBadResponse()
            places = []
            for item in payload["results"]:
                label = item["address"]["freeformAddress"]
                identity = item["id"]
                if (
                    not isinstance(label, str)
                    or not label.strip()
                    or len(label) > 200
                    or not isinstance(identity, str)
                    or not identity
                ):
                    raise ProviderBadResponse()
                point = coordinate((item["position"]["lon"], item["position"]["lat"]))
                places.append(Place(identity, label.strip(), point))
            return places
        except (KeyError, TypeError, InvalidGeometry):
            raise ProviderBadResponse("Search returned an unusable response.") from None
