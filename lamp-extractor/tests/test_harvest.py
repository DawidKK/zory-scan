from shapely import box
from shapely.ops import unary_union

from lamp_extractor import config
from lamp_extractor.harvest import make_tiles


def test_tiles_cover_boundary_with_overlap():
    boundary = box(6543000, 5540000, 6545000, 5541500)
    tiles = make_tiles(boundary)
    assert unary_union([box(*bbox) for bbox in tiles.values()]).covers(boundary)
    assert tiles['0_0'][2] - tiles['0_1'][0] == config.OVERLAP_M


def test_skips_tiles_outside_boundary():
    boundary = box(0, 0, 100, 100).union(box(5000, 5000, 5100, 5100))
    assert len(make_tiles(boundary)) == 2
