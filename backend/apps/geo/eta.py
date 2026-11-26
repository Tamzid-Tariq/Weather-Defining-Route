"""Pure cumulative-profile interpolation; distance-only fallback is always explicit."""

from bisect import bisect_right
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from apps.geo.geometry import finite_number, positive_number

type Progress = tuple[tuple[float, float], ...]


def valid_progress(
    profile: object, distance_m: float, duration_s: int
) -> Progress | None:
    if not isinstance(profile, (list, tuple)) or len(profile) < 2:
        return None
    points: list[tuple[float, float]] = []
    for point in profile:
        if not isinstance(point, (tuple, list)) or len(point) != 2:
            return None
        d, t = point
        if any(not finite_number(n) for n in point):
            return None
        if not 0 <= d <= distance_m or not 0 <= t <= duration_s:
            return None
        if points and (d <= points[-1][0] or t < points[-1][1]):
            return None
        points.append((float(d), float(t)))
    if points[0] != (0, 0) or points[-1] != (distance_m, duration_s):
        return None
    return tuple(points)


@dataclass(frozen=True)
class CheckpointTimes:
    etas: tuple[datetime, ...]
    method: str
    warnings: tuple[str, ...]


def checkpoint_etas(
    offsets_m: tuple[float, ...],
    distance_m: float,
    duration_s: int,
    departure: datetime,
    profile: object = None,
) -> CheckpointTimes:
    if (
        not positive_number(distance_m)
        or type(duration_s) is not int
        or duration_s <= 0
    ):
        raise ValueError("Distance and canonical integer duration must be positive.")
    if departure.utcoffset() is None:
        raise ValueError("Departure must include a UTC offset.")
    if (
        len(offsets_m) < 2
        or offsets_m[0] != 0
        or offsets_m[-1] != distance_m
        or any(not finite_number(d) for d in offsets_m)
        or any(b <= a for a, b in zip(offsets_m, offsets_m[1:], strict=False))
    ):
        raise ValueError("Checkpoint offsets must span the route in increasing order.")
    progress = valid_progress(profile, distance_m, duration_s)
    warnings = () if progress else ("ETA_APPROXIMATED",)
    method = "provider_profile" if progress else "distance_proportional"
    progress = progress or ((0.0, 0.0), (distance_m, float(duration_s)))
    distances = tuple(p[0] for p in progress)
    elapsed: list[float] = []
    for d in offsets_m[:-1]:
        index = bisect_right(distances, d) - 1
        (d0, t0), (d1, t1) = progress[index : index + 2]
        elapsed.append(t0 + (d - d0) / (d1 - d0) * (t1 - t0))
    elapsed.append(duration_s)
    utc = departure.astimezone(UTC)
    return CheckpointTimes(
        tuple(utc + timedelta(seconds=t) for t in elapsed), method, warnings
    )
