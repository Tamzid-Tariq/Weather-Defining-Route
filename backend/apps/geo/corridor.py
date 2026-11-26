"""WX-01 bounded local metric grid. Pure geometry; no weather, clock or I/O."""

import math
from collections.abc import Callable
from dataclasses import dataclass

from apps.geo.geometry import EARTH_RADIUS_M, METERS_PER_MILE, Coord, finite_number

MAX_CANDIDATES = 4096
MAX_INTERSECTIONS = 2_000_000
BUFFER_M = 25 * METERS_PER_MILE


class UnsupportedGeometry(ValueError):
    pass


@dataclass(frozen=True)
class Cell:
    id: str
    center: Coord
    ring: tuple[Coord, ...]

    def as_dict(self) -> dict:
        return {
            "id": self.id,
            "center": list(self.center),
            "geometry": {
                "type": "Polygon",
                "coordinates": [[list(p) for p in self.ring]],
            },
        }


@dataclass(frozen=True)
class Corridor:
    cells: tuple[Cell, ...]
    cell_width_miles: int
    candidate_count: int
    intersection_checks: int
    buffer_miles: int = 25


def intersects_buffer(
    a: Coord, b: Coord, bounds: tuple[float, float, float, float]
) -> bool:
    """Exact segment/rectangle distance in projected coordinates, including tangency."""
    left, bottom, right, top = bounds
    dx, dy = b[0] - a[0], b[1] - a[1]
    low, high = 0.0, 1.0
    for p, q in (
        (-dx, a[0] - left),
        (dx, right - a[0]),
        (-dy, a[1] - bottom),
        (dy, top - a[1]),
    ):
        if p == 0:
            if q < 0:
                break
        elif p < 0:
            low = max(low, q / p)
        else:
            high = min(high, q / p)
        if low > high:
            break
    else:
        return True
    distance_sq = min(
        max(left - p[0], 0, p[0] - right) ** 2 + max(bottom - p[1], 0, p[1] - top) ** 2
        for p in (a, b)
    )
    length_sq = dx * dx + dy * dy
    for x, y in ((left, bottom), (right, bottom), (right, top), (left, top)):
        t = (
            max(0.0, min(1.0, ((x - a[0]) * dx + (y - a[1]) * dy) / length_sq))
            if length_sq
            else 0.0
        )
        distance_sq = min(
            distance_sq, (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2
        )
    return distance_sq <= math.nextafter(BUFFER_M**2, math.inf)


def build_corridor(
    routes: tuple[tuple[Coord, ...], ...],
    max_cells: int = 200,
    *,
    check: Callable[[], None] = lambda: None,
) -> Corridor:
    check()
    if (
        type(max_cells) is not int
        or not 1 <= max_cells <= 200
        or not routes
        or any(len(route) < 2 for route in routes)
    ):
        raise UnsupportedGeometry("Unsupported corridor geometry.")
    points = tuple(point for route in routes for point in route)
    if any(
        len(p) != 2
        or not all(finite_number(v) for v in p)
        or abs(p[0]) > 180
        or abs(p[1]) > 60
        for p in points
    ):
        raise UnsupportedGeometry("Route exceeds the approved local projection extent.")
    anchor = points[0][0]
    unwrapped = tuple(anchor + ((p[0] - anchor + 180) % 360 - 180) for p in points)
    west, east = min(unwrapped), max(unwrapped)
    south, north = min(p[1] for p in points), max(p[1] for p in points)
    if east - west > 60 or north - south > 30 or west < -180 or east > 180:
        raise UnsupportedGeometry("Route exceeds the approved local projection extent.")
    lon0, lat0 = (west + east) / 2, (south + north) / 2
    scale = EARTH_RADIUS_M * math.cos(math.radians(lat0))

    def project(point: Coord) -> Coord:
        check()
        lon = anchor + ((point[0] - anchor + 180) % 360 - 180)
        return scale * math.radians(lon - lon0), EARTH_RADIUS_M * math.radians(
            point[1] - lat0
        )

    def inverse(x: float, y: float) -> Coord:
        lon, lat = (
            lon0 + math.degrees(x / scale),
            lat0 + math.degrees(y / EARTH_RADIUS_M),
        )
        if abs(lon) > 180 or abs(lat) > 90:
            raise UnsupportedGeometry(
                "Corridor cells cross an unsupported date line or pole."
            )
        return lon, lat

    segments = tuple(
        (project(a), project(b))
        for route in routes
        for a, b in zip(route, route[1:], strict=False)
    )
    xs = tuple(project(p)[0] for p in points)
    ys = tuple(project(p)[1] for p in points)
    width_miles = 25
    for _ in range(24):
        check()
        width = width_miles * METERS_PER_MILE

        def index(value: float, cell_width: float = width) -> int:
            return math.floor(value / cell_width + 0.5)

        gx0, gx1 = index(min(xs) - BUFFER_M), index(max(xs) + BUFFER_M)
        gy0, gy1 = index(min(ys) - BUFFER_M), index(max(ys) + BUFFER_M)
        candidates = (gx1 - gx0 + 1) * (gy1 - gy0 + 1)
        if candidates > MAX_CANDIDATES:
            width_miles *= 2
            continue
        ranges = []
        checks = 0
        for a, b in segments:
            check()
            x0, x1 = (
                index(min(a[0], b[0]) - BUFFER_M),
                index(max(a[0], b[0]) + BUFFER_M),
            )
            y0, y1 = (
                index(min(a[1], b[1]) - BUFFER_M),
                index(max(a[1], b[1]) + BUFFER_M),
            )
            checks += (x1 - x0 + 1) * (y1 - y0 + 1)
            if checks > MAX_INTERSECTIONS:
                break
            ranges.append((a, b, x0, x1, y0, y1))
        if checks > MAX_INTERSECTIONS:
            width_miles *= 2
            continue
        retained = set()
        for a, b, x0, x1, y0, y1 in ranges:
            for iy in range(y0, y1 + 1):
                check()
                for ix in range(x0, x1 + 1):
                    if (ix, iy) not in retained and intersects_buffer(
                        a,
                        b,
                        (
                            (ix - 0.5) * width,
                            (iy - 0.5) * width,
                            (ix + 0.5) * width,
                            (iy + 0.5) * width,
                        ),
                    ):
                        retained.add((ix, iy))
                if len(retained) > max_cells:
                    break
            if len(retained) > max_cells:
                break
        if len(retained) > max_cells:
            width_miles *= 2
            continue
        cells = []
        for ix, iy in sorted(retained, key=lambda cell: (cell[1], cell[0])):
            left, bottom, right, top = (
                (ix - 0.5) * width,
                (iy - 0.5) * width,
                (ix + 0.5) * width,
                (iy + 0.5) * width,
            )
            ring = tuple(
                inverse(x, y)
                for x, y in (
                    (left, bottom),
                    (right, bottom),
                    (right, top),
                    (left, top),
                    (left, bottom),
                )
            )
            cells.append(
                Cell(
                    f"cell-{width_miles}-{ix}-{iy}",
                    inverse(ix * width, iy * width),
                    ring,
                )
            )
        if not cells:
            raise UnsupportedGeometry("Empty corridor geometry.")
        return Corridor(tuple(cells), width_miles, candidates, checks)
    raise UnsupportedGeometry("Corridor enumeration exceeds the approved work limit.")
