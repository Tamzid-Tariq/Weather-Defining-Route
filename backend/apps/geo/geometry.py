"""Distance along full WGS84 paths using a spherical great-circle approximation."""

from __future__ import annotations

import math
from bisect import bisect_left, bisect_right
from collections.abc import Callable
from dataclasses import dataclass

METERS_PER_MILE = 1609.344
EARTH_RADIUS_M = 6_371_008.8
MAX_CHECKPOINTS = 1000
type Coord = tuple[float, float]


class InvalidGeometry(ValueError):
    pass


class TooManyCheckpoints(ValueError):
    pass


def finite_number(value: object) -> bool:
    try:
        return type(value) in (int, float) and math.isfinite(value)
    except OverflowError:
        return False


def positive_number(value: object) -> bool:
    return finite_number(value) and value > 0


def coordinate(value: object) -> Coord:
    if (
        not isinstance(value, (tuple, list))
        or len(value) != 2
        or any(
            type(n) not in (int, float) or (type(n) is float and not math.isfinite(n))
            for n in value
        )
        or not -180 <= value[0] <= 180
        or not -90 <= value[1] <= 90
    ):
        raise InvalidGeometry("Invalid WGS84 coordinate.")
    return float(value[0]), float(value[1])


def distance_m(a: Coord, b: Coord) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(min(1.0, max(0.0, h))))


def interpolate(a: Coord, b: Coord, fraction: float) -> Coord:
    if fraction <= 0:
        return a
    if fraction >= 1:
        return b
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    bearing = math.atan2(
        math.sin(lon2 - lon1) * math.cos(lat2),
        math.cos(lat1) * math.sin(lat2)
        - math.sin(lat1) * math.cos(lat2) * math.cos(lon2 - lon1),
    )
    angle = distance_m(a, b) / EARTH_RADIUS_M * fraction
    lat = math.asin(
        max(
            -1.0,
            min(
                1.0,
                math.sin(lat1) * math.cos(angle)
                + math.cos(lat1) * math.sin(angle) * math.cos(bearing),
            ),
        )
    )
    lon = lon1 + math.atan2(
        math.sin(bearing) * math.sin(angle) * math.cos(lat1),
        math.cos(angle) - math.sin(lat1) * math.sin(lat),
    )
    return ((math.degrees(lon) + 180) % 360 - 180, math.degrees(lat))


@dataclass(frozen=True)
class RouteGeometry:
    coordinates: tuple[Coord, ...]
    offsets_m: tuple[float, ...]
    distance_m: float
    warnings: tuple[str, ...]

    @classmethod
    def build(
        cls,
        points: object,
        provider_distance_m: float,
        *,
        check: Callable[[], None] = lambda: None,
    ) -> RouteGeometry:
        if not isinstance(points, (list, tuple)) or not positive_number(
            provider_distance_m
        ):
            raise InvalidGeometry(
                "A positive provider distance and geometry are required."
            )
        vertices: list[Coord] = []
        offsets = [0.0]
        for index, item in enumerate(points):
            if index % 256 == 0:
                check()
            point = coordinate(item)
            if vertices:
                length = distance_m(vertices[-1], point)
                if length == 0:
                    continue
                offsets.append(offsets[-1] + length)
            vertices.append(point)
        if len(vertices) < 2 or offsets[-1] <= 0:
            raise InvalidGeometry("Route geometry must have positive length.")
        total = offsets[-1]
        warnings = (
            ("GEOMETRY_DISTANCE_MISMATCH",)
            if abs(total - provider_distance_m) / provider_distance_m > 0.01
            else ()
        )
        scaled = tuple(d / total * provider_distance_m for d in offsets[:-1]) + (
            provider_distance_m,
        )
        return cls(tuple(vertices), scaled, provider_distance_m, warnings)

    def point_at(self, offset_m: float) -> Coord:
        if not math.isfinite(offset_m) or not 0 <= offset_m <= self.distance_m:
            raise InvalidGeometry("Offset lies outside the route.")
        if offset_m == self.distance_m:
            return self.coordinates[-1]
        index = bisect_right(self.offsets_m, offset_m) - 1
        start, end = self.offsets_m[index : index + 2]
        return interpolate(
            self.coordinates[index],
            self.coordinates[index + 1],
            (offset_m - start) / (end - start),
        )

    def clip(self, start_m: float, end_m: float) -> tuple[Coord, ...]:
        if not 0 <= start_m < end_m <= self.distance_m:
            raise InvalidGeometry("Invalid clip boundaries.")
        return (
            (self.point_at(start_m),)
            + self.coordinates[
                bisect_right(self.offsets_m, start_m) : bisect_left(
                    self.offsets_m, end_m
                )
            ]
            + (self.point_at(end_m),)
        )


def checkpoint_count(total_m: float, interval_miles: int) -> int:
    if (
        not positive_number(total_m)
        or type(interval_miles) is not int
        or interval_miles not in (10, 25, 50)
    ):
        raise InvalidGeometry("Use a positive distance and a 10/25/50-mile interval.")
    quotient = total_m / (interval_miles * METERS_PER_MILE)
    nearest = round(quotient)
    if nearest > 0 and abs(total_m - nearest * interval_miles * METERS_PER_MILE) < 1e-7:
        quotient = nearest
    return math.ceil(quotient) + 1


def checkpoint_offsets(total_m: float, interval_miles: int) -> tuple[float, ...]:
    count = checkpoint_count(total_m, interval_miles)
    if count > MAX_CHECKPOINTS:
        raise TooManyCheckpoints("Choose a larger checkpoint interval or shorter trip.")
    step = interval_miles * METERS_PER_MILE
    return tuple(i * step for i in range(count - 1)) + (total_m,)


@dataclass(frozen=True)
class Checkpoint:
    index: int
    distance_m: float
    coordinates: Coord


def sample_checkpoints(
    geometry: RouteGeometry, interval_miles: int
) -> tuple[Checkpoint, ...]:
    return tuple(
        Checkpoint(i, d, geometry.point_at(d))
        for i, d in enumerate(checkpoint_offsets(geometry.distance_m, interval_miles))
    )


@dataclass(frozen=True)
class Zone:
    checkpoint_index: int
    start_m: float
    end_m: float
    geometry: tuple[Coord, ...]


def centered_zones(
    geometry: RouteGeometry, checkpoints: tuple[Checkpoint, ...]
) -> tuple[Zone, ...]:
    distances = tuple(p.distance_m for p in checkpoints)
    if (
        len(distances) < 2
        or distances[0] != 0
        or distances[-1] != geometry.distance_m
        or any(b <= a for a, b in zip(distances, distances[1:], strict=False))
    ):
        raise InvalidGeometry(
            "Checkpoints must partition the route in increasing order."
        )
    bounds = (
        (0.0,)
        + tuple((a + b) / 2 for a, b in zip(distances, distances[1:], strict=False))
        + (geometry.distance_m,)
    )
    return tuple(
        Zone(i, a, b, geometry.clip(a, b))
        for i, (a, b) in enumerate(zip(bounds, bounds[1:], strict=False))
    )
