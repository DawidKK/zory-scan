import pytest

from lamp_extractor.geo import pixel_to_2177, to_wgs84

BBOX = (6549238.99, 5545984.49, 6549752.19, 5546295.09)


def test_pixel_to_2177():
    assert pixel_to_2177(0, 0, BBOX, 2566, 1553) == pytest.approx((6549239.09, 5546294.99))
    assert pixel_to_2177(2565, 1552, BBOX, 2566, 1553) == pytest.approx((6549752.09, 5545984.59))


def test_to_wgs84_on_central_meridian():
    # południk osiowy strefy 6 to 18°E, E = 6 500 000
    lon, lat = to_wgs84(6500000, 5546000)
    assert lon == pytest.approx(18, abs=1e-9)
    assert 50.0 < lat < 50.1


def test_sample_is_in_zory():
    lon, lat = to_wgs84(6549266.19, 5546277.29)
    assert 18.6 < lon < 18.8 and 50.0 < lat < 50.1
