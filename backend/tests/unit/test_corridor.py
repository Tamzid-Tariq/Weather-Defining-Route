import pytest

from apps.geo.corridor import UnsupportedGeometry, build_corridor


def test_curved_union_grid_covers_route_vertices_and_segment_interiors():
    routes = (
        ((-87.6, 41.9), (-86, 44), (-83, 42.3)),
        ((-87.6, 41.9), (-84, 40), (-83, 42.3)),
    )
    grid = build_corridor(routes)
    assert 0 < len(grid.cells) <= 200
    assert grid.buffer_miles == 25 and grid.cell_width_miles >= 25
    for lon, lat in [point for route in routes for point in route] + [(-85.5, 40.95)]:
        assert any(
            min(p[0] for p in cell.ring) <= lon <= max(p[0] for p in cell.ring)
            and min(p[1] for p in cell.ring) <= lat <= max(p[1] for p in cell.ring)
            for cell in grid.cells
        )
    assert all(
        cell.ring[0] == cell.ring[-1] and len(cell.ring) == 5 for cell in grid.cells
    )
    assert len({cell.id for cell in grid.cells}) == len(grid.cells)
    assert build_corridor(routes[::-1]) == grid


def test_long_trip_coarsens_and_budget_coarsening_preserves_area():
    routes = (((-120, 30), (-100, 35), (-75, 45)),)
    grid = build_corridor(routes)
    assert len(grid.cells) <= 200 and grid.cell_width_miles > 25
    smaller = build_corridor(routes, max_cells=8)
    assert len(smaller.cells) <= 8 and smaller.cell_width_miles >= grid.cell_width_miles


@pytest.mark.parametrize(
    "routes",
    [
        (),
        (((0, 70), (1, 71)),),
        (((0, -20), (1, 20)),),
        (((0, 0), (90, 1)),),
        (((179, 0), (-179, 1)),),
        (((0, 0),),),
        (((float("nan"), 0), (1, 1)),),
    ],
)
def test_unsupported_extent_and_invalid_paths_are_explicit(routes):
    with pytest.raises(UnsupportedGeometry):
        build_corridor(routes)


def test_dense_paths_and_wide_extents_bound_enumeration_before_geometry():
    path = tuple((-120 + i * 45 / 10000, 30 + i * 15 / 10000) for i in range(10001))
    grid = build_corridor((path,))
    assert len(grid.cells) <= 200
    assert grid.candidate_count <= 4096 and grid.intersection_checks <= 2_000_000
