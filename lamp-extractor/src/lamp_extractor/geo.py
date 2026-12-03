from pyproj import Transformer

# (E, N) w metrach PL-2000 strefa 6 → (lon, lat)
_TO_WGS84 = Transformer.from_crs('EPSG:2177', 'EPSG:4326', always_xy=True)


def pixel_to_2177(
    col: float, row: float, bbox: tuple[float, float, float, float], width: int, height: int
) -> tuple[float, float]:
    """Środek piksela → (E, N). bbox = (minE, minN, maxE, maxN)."""
    min_e, min_n, max_e, max_n = bbox
    return min_e + (col + 0.5) * (max_e - min_e) / width, max_n - (row + 0.5) * (max_n - min_n) / height


def to_wgs84(e: float, n: float) -> tuple[float, float]:
    return _TO_WGS84.transform(e, n)
