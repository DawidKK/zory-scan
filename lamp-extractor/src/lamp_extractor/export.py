import hashlib
import json
from datetime import date

import numpy as np
from shapely import Point, prepare
from shapely.geometry import shape

from . import config
from .geo import to_wgs84
from .harvest import STATE_FILE

OUTPUT_FILE = config.DATA_DIR / 'lampy_zory.geojson'

Lamp = tuple[float, float, float, str]


def merge_duplicates(lamps: list[Lamp]) -> list[Lamp]:
    """Z latarni (E, N, zgodność, kafel) bliższych niż MERGE_M zostaje najlepiej dopasowana."""
    lamps = sorted(lamps, key=lambda lamp: (-lamp[2], lamp))
    points = np.array([lamp[:2] for lamp in lamps]).reshape(-1, 2)
    free = np.ones(len(lamps), bool)
    kept = []
    for index, lamp in enumerate(lamps):
        if free[index]:
            kept.append(lamp)
            free &= np.hypot(*(points - points[index]).T) >= config.MERGE_M
    return kept


def lamp_id(e: float, n: float) -> str:
    # shortcut: hash zmienia się, gdy latarnia przesunie się o piksel; przed drugim importem zamienić na ID z GESUT (SPEC.md, sekcja 13)
    return hashlib.sha1(f'{e:.1f},{n:.1f}'.encode()).hexdigest()[:16]


def feature(lamp: Lamp, extracted_at: str) -> dict:
    e, n, score, tile_id = lamp
    lon, lat = to_wgs84(e, n)
    return {
        'type': 'Feature',
        'geometry': {'type': 'Point', 'coordinates': [round(lon, 7), round(lat, 7)]},
        'properties': {
            'id': lamp_id(e, n), 'source': 'gesut_wms', 'confidence': round(score, 2),
            'tile_id': tile_id, 'extracted_at': extracted_at,
        },
    }


def export() -> None:
    if not STATE_FILE.exists():
        raise SystemExit('Brak pobranych danych. Najpierw uruchom: lamp-extractor harvest')
    state = json.loads(STATE_FILE.read_text())
    if len(state['tiles']) < state['total']:
        raise SystemExit(f"Pobieranie niepełne ({len(state['tiles'])}/{state['total']} kafli). Dokończ: lamp-extractor harvest")

    boundary = shape(state['boundary'])
    prepare(boundary)
    found = [(*lamp, tile_id) for tile_id, lamps in state['tiles'].items() for lamp in lamps]
    merged = merge_duplicates(found)
    inside = sorted(lamp for lamp in merged if boundary.covers(Point(lamp[:2])))

    extracted_at = date.fromtimestamp(STATE_FILE.stat().st_mtime).isoformat()
    lines = ',\n'.join(json.dumps(feature(lamp, extracted_at), separators=(',', ':')) for lamp in inside)
    OUTPUT_FILE.write_text(f'{{"type":"FeatureCollection","features":[\n{lines}\n]}}\n')
    print(f'Latarnie: {len(inside)} (wykrycia: {len(found)}, po scaleniu: {len(merged)}, '
          f'poza granicą: {len(merged) - len(inside)}), plik: {OUTPUT_FILE}')
