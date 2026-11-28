"""TomTom v1 normalization using an injected, bounded JSON transport."""

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from apps.geo.eta import Progress, valid_progress
from apps.geo.geometry import Coord, InvalidGeometry, RouteGeometry, positive_number


class ProviderBadResponse(Exception):
    pass


class ProviderResponseTooLarge(ProviderBadResponse):
    pass


class HostedResponseTooLarge(ProviderBadResponse):
    pass


class ProviderTimeout(Exception):
    pass


class ProviderQuotaExhausted(Exception):
    def __init__(self, message: str = "", *, retry_after: int | None = None):
        super().__init__(message)
        self.retry_after = retry_after


class ProviderUnavailable(Exception):
    pass


class ProviderHTTPError(ProviderUnavailable):
    def __init__(self, status_code: int | None = None):
        super().__init__()
        self.status_code = status_code


class ProviderAccessRejected(ProviderHTTPError):
    pass


class ProviderNotConfigured(ProviderUnavailable):
    pass


class JsonTransport(Protocol):
    def get(self, path: str, params: tuple[tuple[str, str], ...]) -> object: ...


@dataclass(frozen=True)
class TruckProfile:
    """v1 deliberately sends no unverified dimensions or gross vehicle weight."""

    travel_mode: str = "truck"


@dataclass(frozen=True)
class ProviderRoute:
    provider_index: int
    geometry: tuple[Coord, ...]
    distance_m: float
    duration_s: int
    progress: Progress | None


class RoutingProvider(Protocol):
    def get_routes(
        self,
        origin: Coord,
        destination: Coord,
        depart_at: datetime,
        truck_profile: TruckProfile,
        max_routes: int = 3,
    ) -> list[ProviderRoute]: ...


OPTIONS = (
    ("routeType", "fastest"),
    ("traffic", "true"),
    ("routeRepresentation", "polyline"),
    ("extendedRouteRepresentation", "distance"),
    ("extendedRouteRepresentation", "travelTime"),
)


def route_cache_key(
    origin: Coord,
    destination: Coord,
    departure: datetime,
    profile: TruckProfile,
    max_routes: int = 3,
) -> tuple:
    """Identity only: provider data caching remains disabled pending FT-5."""
    if departure.utcoffset() is None:
        raise ValueError("Departure must include a UTC offset.")
    return (
        "tomtom-v1",
        origin,
        destination,
        departure.astimezone(UTC).isoformat(),
        profile,
        OPTIONS,
        max_routes,
    )


def normalize_routes(payload: object, max_routes: int = 3) -> list[ProviderRoute]:
    try:
        if (
            not isinstance(payload, dict)
            or not isinstance(payload.get("routes"), list)
            or len(payload["routes"]) > max_routes
        ):
            raise ProviderBadResponse()
        routes: list[ProviderRoute] = []
        seen: set[tuple[Coord, ...]] = set()
        for index, raw in enumerate(payload["routes"]):
            distance = raw["summary"]["lengthInMeters"]
            duration = raw["summary"]["travelTimeInSeconds"]
            if not positive_number(distance) or not positive_number(duration):
                raise ProviderBadResponse()
            duration = max(1, math.floor(duration + 0.5))
            if not isinstance(raw["legs"], list) or not raw["legs"]:
                raise ProviderBadResponse()
            points = []
            for leg in raw["legs"]:
                if not isinstance(leg["points"], list) or len(leg["points"]) < 2:
                    raise ProviderBadResponse()
                points.extend((p["longitude"], p["latitude"]) for p in leg["points"])
            geometry = RouteGeometry.build(points, distance)
            progress_raw = raw.get("progress")
            profile = None
            if isinstance(progress_raw, list):
                profile = valid_progress(
                    [
                        (p.get("distanceInMeters"), p.get("travelTimeInSeconds"))
                        if isinstance(p, dict)
                        else None
                        for p in progress_raw
                    ],
                    distance,
                    duration,
                )
            if geometry.coordinates not in seen:
                seen.add(geometry.coordinates)
                routes.append(
                    ProviderRoute(
                        index, geometry.coordinates, distance, duration, profile
                    )
                )
        return routes
    except (KeyError, TypeError, ValueError, OverflowError, InvalidGeometry):
        raise ProviderBadResponse("Routing returned an unusable response.") from None


class TomTomRouting:
    def __init__(self, transport: JsonTransport):
        self.transport = transport

    def get_routes(
        self,
        origin: Coord,
        destination: Coord,
        depart_at: datetime,
        truck_profile: TruckProfile,
        max_routes: int = 3,
    ) -> list[ProviderRoute]:
        if (
            truck_profile.travel_mode != "truck"
            or type(max_routes) is not int
            or not 1 <= max_routes <= 3
            or depart_at.utcoffset() is None
        ):
            raise ValueError(
                "Truck mode, aware departure and 1–3 total routes are required."
            )
        path = f"/routing/1/calculateRoute/{origin[1]},{origin[0]}:{destination[1]},{destination[0]}/json"
        params = OPTIONS + (
            ("travelMode", "truck"),
            ("maxAlternatives", str(max_routes - 1)),
            ("departAt", depart_at.astimezone(UTC).isoformat().replace("+00:00", "Z")),
        )
        routes = normalize_routes(self.transport.get(path, params), max_routes)
        try:
            for route in routes:
                depart_at.astimezone(UTC) + timedelta(seconds=route.duration_s)
        except OverflowError:
            raise ProviderBadResponse(
                "Provider duration cannot produce a valid arrival."
            ) from None
        return routes
