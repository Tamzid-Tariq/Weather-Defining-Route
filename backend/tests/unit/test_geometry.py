import math

import pytest

from apps.geo.geometry import (
    METERS_PER_MILE as MI,
)
from apps.geo.geometry import (
    InvalidGeometry,
    RouteGeometry,
    TooManyCheckpoints,
    centered_zones,
    checkpoint_count,
    checkpoint_offsets,
    distance_m,
    sample_checkpoints,
)


@pytest.mark.parametrize(
    ("miles", "expected"), [(5, [0, 5]), (50, [0, 25, 50]), (61, [0, 25, 50, 61])]
)
def test_checkpoint_endpoints_and_residual(miles, expected):
    assert checkpoint_offsets(miles * MI, 25) == pytest.approx(
        [n * MI for n in expected]
    )


def test_curved_path_scaling_duplicate_vertices_and_centered_zones():
    points = [(0, 0), (1, 0), (1, 0), (1, 1)]
    geometry = RouteGeometry.build(points, 100 * MI)
    checkpoints = sample_checkpoints(geometry, 25)
    assert checkpoints[0].coordinates == (0, 0)
    assert checkpoints[-1].coordinates == (1, 1)
    assert checkpoints[2].coordinates == pytest.approx((1, 0))
    assert checkpoints[1].coordinates == pytest.approx((0.5, 0))
    assert geometry.warnings == ("GEOMETRY_DISTANCE_MISMATCH",)
    zones = centered_zones(geometry, checkpoints)
    assert [(z.end_m - z.start_m) / MI for z in zones] == pytest.approx(
        [12.5, 25, 25, 25, 12.5]
    )
    assert sum(z.end_m - z.start_m for z in zones) == pytest.approx(100 * MI)
    for a, b in zip(zones, zones[1:], strict=False):
        assert a.end_m == b.start_m
        assert a.geometry[-1] == b.geometry[0]
    assert zones[2].geometry[1] == (1, 0)


def test_small_discrepancy_is_still_scaled_without_warning():
    points = [(0, 0), (1, 0)]
    total = distance_m(*points) * 1.005
    geometry = RouteGeometry.build(points, total)
    assert geometry.warnings == ()
    assert geometry.offsets_m[-1] == total
    assert geometry.point_at(total / 2) == pytest.approx((0.5, 0))


def test_high_latitude_and_dateline_use_short_great_circle():
    for points in [[(179, 60), (-179, 60)], [(-40, 70), (40, 70)]]:
        total = distance_m(*points)
        geometry = RouteGeometry.build(points, total)
        midpoint = geometry.point_at(total / 2)
        assert distance_m(points[0], midpoint) == pytest.approx(total / 2)
        assert distance_m(midpoint, points[1]) == pytest.approx(total / 2)
        clipped = geometry.clip(total * 0.25, total * 0.75)
        assert distance_m(*clipped) == pytest.approx(total / 2)


@pytest.mark.parametrize(
    "points",
    [
        [],
        [(0, 0)],
        [(0, 0), (0, 0)],
        [(181, 0), (0, 0)],
        [(0, 91), (0, 0)],
        [(True, 0), (0, 0)],
        [(math.nan, 0), (0, 0)],
    ],
)
def test_invalid_geometry(points):
    with pytest.raises(InvalidGeometry):
        RouteGeometry.build(points, 10)


@pytest.mark.parametrize("total", [0, -1, math.nan, math.inf, True])
def test_invalid_provider_distance(total):
    with pytest.raises(InvalidGeometry):
        RouteGeometry.build([(0, 0), (1, 0)], total)


def test_checkpoint_cap_and_endpoint_roundoff():
    assert checkpoint_count(9990 * MI, 10) == 1000
    assert len(checkpoint_offsets(9990 * MI, 10)) == 1000
    with pytest.raises(TooManyCheckpoints):
        checkpoint_offsets(10000 * MI, 10)
    assert len(checkpoint_offsets(50 * MI + 1e-8, 25)) == 3
    assert len(checkpoint_offsets(50 * MI + 1, 25)) == 4


def test_invalid_offsets_and_intervals():
    geometry = RouteGeometry.build([(0, 0), (1, 0)], 100)
    for offset in [-1, 101, math.nan]:
        with pytest.raises(InvalidGeometry):
            geometry.point_at(offset)
    with pytest.raises(InvalidGeometry):
        geometry.clip(50, 50)
    with pytest.raises(InvalidGeometry):
        checkpoint_count(100, True)
