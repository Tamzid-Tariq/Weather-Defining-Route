"""Route-only preview: deliberately contains no weather, risk or recommendation."""

from collections.abc import Callable
from datetime import UTC, datetime

from apps.geo.eta import checkpoint_etas
from apps.geo.geometry import (
    MAX_CHECKPOINTS,
    METERS_PER_MILE,
    RouteGeometry,
    TooManyCheckpoints,
    centered_zones,
    checkpoint_count,
    sample_checkpoints,
)
from apps.routing.tomtom import RoutingProvider, TruckProfile


def timestamp(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def preview_trip(
    trip: dict,
    routing: RoutingProvider,
    mode: str,
    canonical_offsets: dict | None = None,
    check: Callable[[], None] = lambda: None,
) -> dict:
    check()
    routes = routing.get_routes(
        trip["origin"]["coordinates"],
        trip["destination"]["coordinates"],
        trip["departure_time"],
        TruckProfile(),
        max_routes=3,
    )
    check()
    interval = trip["checkpoint_interval_miles"]
    if sum(checkpoint_count(r.distance_m, interval) for r in routes) > MAX_CHECKPOINTS:
        raise TooManyCheckpoints("Choose a larger checkpoint interval or shorter trip.")
    output = []
    warnings = (
        ["NO_ROUTES"]
        if not routes
        else (["FEWER_ROUTES_THAN_REQUESTED"] if len(routes) < 3 else [])
    )
    for route in routes:
        check()
        geometry = RouteGeometry.build(route.geometry, route.distance_m, check=check)
        checkpoints = sample_checkpoints(geometry, interval)
        if canonical_offsets is not None:
            canonical_offsets[f"route-{route.provider_index}"] = tuple(
                p.distance_m for p in checkpoints
            )
        times = checkpoint_etas(
            tuple(p.distance_m for p in checkpoints),
            route.distance_m,
            route.duration_s,
            trip["departure_time"],
            route.progress,
        )
        output.append(
            {
                "id": f"route-{route.provider_index}",
                "provider_index": route.provider_index,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [list(p) for p in geometry.coordinates],
                },
                "distance_miles": route.distance_m / METERS_PER_MILE,
                "duration_seconds": route.duration_s,
                "arrival_time": timestamp(times.etas[-1]),
                "eta_method": times.method,
                "checkpoints": [
                    {
                        "index": p.index,
                        "coordinates": list(p.coordinates),
                        "distance_miles": p.distance_m / METERS_PER_MILE,
                        "eta": timestamp(eta),
                    }
                    for p, eta in zip(checkpoints, times.etas, strict=True)
                ],
                "zones": [
                    {
                        "checkpoint_index": z.checkpoint_index,
                        "start_miles": z.start_m / METERS_PER_MILE,
                        "end_miles": z.end_m / METERS_PER_MILE,
                        "geometry": {
                            "type": "LineString",
                            "coordinates": [list(p) for p in z.geometry],
                        },
                    }
                    for z in centered_zones(geometry, checkpoints)
                ],
                "warnings": list(geometry.warnings + times.warnings),
            }
        )
        check()
    return {
        "provider_mode": mode,
        "assessment": "not_performed",
        "routes": output,
        "warnings": warnings,
    }
