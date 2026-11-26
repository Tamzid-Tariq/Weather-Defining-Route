"""Explicit mock/live selection. A provider error never selects sample data."""

import os
from datetime import datetime

from apps.geo.geometry import Coord, distance_m
from apps.geocoding.tomtom import GeocodingProvider, Place, TomTomGeocoding
from apps.routing.http import TomTomHTTP
from apps.routing.tomtom import (
    ProviderNotConfigured,
    ProviderRoute,
    RoutingProvider,
    TomTomRouting,
    TruckProfile,
)
from config.local_live import local_live_enabled

# Hand-authored fictional roads, not retained TomTom data or navigable directions.
SAMPLE_PLACES = (
    Place("sample-chicago", "Chicago, IL, USA", (-87.6298, 41.8781)),
    Place("sample-detroit", "Detroit, MI, USA", (-83.0458, 42.3314)),
)
SAMPLE_PATHS = (
    (
        (-87.6298, 41.8781),
        (-86.7, 41.5),
        (-85.2, 41.7),
        (-84.1, 42.1),
        (-83.0458, 42.3314),
    ),
    (
        (-87.6298, 41.8781),
        (-86.8, 42.5),
        (-85.0, 42.7),
        (-83.8, 42.5),
        (-83.0458, 42.3314),
    ),
    (
        (-87.6298, 41.8781),
        (-86.2, 41.3),
        (-84.8, 41.6),
        (-83.7, 41.9),
        (-83.0458, 42.3314),
    ),
)


class SampleGeocoding:
    def search(self, query: str, limit: int) -> list[Place]:
        return [p for p in SAMPLE_PLACES if query.casefold() in p.label.casefold()][
            :limit
        ]


class SampleRouting:
    def get_routes(
        self,
        origin: Coord,
        destination: Coord,
        depart_at: datetime,
        truck_profile: TruckProfile,
        max_routes: int = 3,
    ) -> list[ProviderRoute]:
        pair = (SAMPLE_PLACES[0].coordinates, SAMPLE_PLACES[1].coordinates)
        if (origin, destination) not in (pair, pair[::-1]):
            return []
        routes = []
        for index, path in enumerate(SAMPLE_PATHS[:max_routes]):
            points = path if origin == pair[0] else path[::-1]
            total = sum(
                distance_m(a, b) for a, b in zip(points, points[1:], strict=False)
            )
            duration = (18000, 19200, 20100)[index]
            # Deliberately nonuniform cumulative timing exercises interpolation.
            progress = (
                (0.0, 0.0),
                (total / 2, duration * 0.4),
                (total, float(duration)),
            )
            routes.append(ProviderRoute(index, points, total, duration, progress))
        return routes


def providers() -> tuple[str, GeocodingProvider, RoutingProvider]:
    mode = os.environ.get("PROVIDER_MODE", "mock")
    if mode == "mock":
        return mode, SampleGeocoding(), SampleRouting()
    gates = set(os.environ.get("LIVE_GATES_APPROVED", "").replace(",", " ").split())
    key = os.environ.get("TOMTOM_API_KEY", "")
    if (
        mode != "live"
        or (not local_live_enabled() and not {"FT-1", "FT-5"} <= gates)
        or not key
    ):
        raise ProviderNotConfigured("Live routing/search gates are not configured.")
    transport = TomTomHTTP(key)
    return mode, TomTomGeocoding(transport), TomTomRouting(transport)
