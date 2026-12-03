import json
import math
import time

import cv2
import numpy as np
import requests
from requests.adapters import HTTPAdapter
from shapely import box
from shapely.geometry import mapping, shape
from shapely.geometry.base import BaseGeometry
from urllib3.util import Retry

from . import config
from .detect import detect
from .geo import pixel_to_2177

STATE_FILE = config.DATA_DIR / 'harvest_state.json'
TILES_DIR = config.DATA_DIR / 'debug' / 'tiles'

Bbox = tuple[float, float, float, float]


def make_session() -> requests.Session:
    session = requests.Session()
    session.headers['User-Agent'] = config.USER_AGENT
    retry = Retry(total=4, backoff_factor=2, status_forcelist=[429, 500, 502, 503, 504])
    session.mount('https://', HTTPAdapter(max_retries=retry))
    return session


def fetch_boundary(session: requests.Session) -> BaseGeometry:
    """Granica miasta w EPSG:2177."""
    response = session.get(config.WFS_URL, timeout=60, params={
        'SERVICE': 'WFS', 'VERSION': '1.1.0', 'REQUEST': 'GetFeature', 'TYPENAME': 'granice_gminy',
        'SRSNAME': 'EPSG:2177', 'OUTPUTFORMAT': 'application/json',
    })
    response.raise_for_status()
    return shape(response.json()['features'][0]['geometry'])


def make_tiles(boundary: BaseGeometry) -> dict[str, Bbox]:
    """Kafle (minE, minN, maxE, maxN) przecinające granicę, z nakładką."""
    size = config.TILE_PX * config.PIXEL_M
    step = size - config.OVERLAP_M
    min_e, min_n, max_e, max_n = boundary.bounds
    tiles = {}
    for row in range(math.ceil((max_n - min_n) / step)):
        for col in range(math.ceil((max_e - min_e) / step)):
            e, n = min_e + col * step, min_n + row * step
            bbox = (e, n, e + size, n + size)
            if boundary.intersects(box(*bbox)):
                tiles[f'{row}_{col}'] = bbox
    return tiles


def fetch_tile(session: requests.Session, bbox: Bbox) -> bytes:
    min_e, min_n, max_e, max_n = bbox
    response = session.get(config.WMS_URL, timeout=120, params={
        'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': config.LAYER, 'STYLES': '',
        'CRS': 'EPSG:2177', 'BBOX': f'{min_n},{min_e},{max_n},{max_e}',  # WMS 1.3.0: najpierw północ
        'WIDTH': config.TILE_PX, 'HEIGHT': config.TILE_PX, 'FORMAT': 'image/png', 'TRANSPARENT': 'TRUE',
    })
    response.raise_for_status()
    # Błędy WMS przychodzą jako XML z kodem 200.
    if not response.headers.get('Content-Type', '').startswith('image/png'):
        raise requests.RequestException(f'zamiast obrazu: {response.text[:200]}')
    return response.content


def tile_lamps(png: bytes, bbox: Bbox) -> list[tuple[float, float, float]]:
    """Latarnie na kaflu: (E, N, zgodność)."""
    image = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_UNCHANGED)
    if image is None or image.shape != (config.TILE_PX, config.TILE_PX, 4):
        raise ValueError(f'nieoczekiwany obraz: {None if image is None else image.shape}')
    return [
        (*pixel_to_2177(x, y, bbox, config.TILE_PX, config.TILE_PX), score) for x, y, score in detect(image)
    ]


def harvest(limit: int | None = None, keep_tiles: bool = False) -> None:
    session = make_session()
    boundary = fetch_boundary(session)
    tiles = make_tiles(boundary)
    done = json.loads(STATE_FILE.read_text())['tiles'] if STATE_FILE.exists() else {}
    if tiles.keys() <= done.keys():
        done = {}  # poprzednie pobieranie było kompletne, więc to jest odświeżenie danych
    todo = [tile_id for tile_id in tiles if tile_id not in done][:limit]
    print(f'Kafle: {len(tiles)}, gotowe: {len(done)}, do pobrania teraz: {len(todo)}')

    started = time.monotonic()
    failed = []
    for index, tile_id in enumerate(todo, 1):
        time.sleep(config.REQUEST_INTERVAL_S)
        try:
            png = fetch_tile(session, tiles[tile_id])
            done[tile_id] = tile_lamps(png, tiles[tile_id])
        except (requests.RequestException, ValueError) as error:
            failed.append(tile_id)
            print(f'[{index}/{len(todo)}] {tile_id}: BŁĄD {error}')
            if index >= 3 and failed[-3:] == todo[index - 3:index]:
                raise SystemExit('Trzy błędy z rzędu, przerywam. Uruchom ponownie, żeby wznowić.')
            continue
        if keep_tiles:
            TILES_DIR.mkdir(parents=True, exist_ok=True)
            (TILES_DIR / f'{tile_id}.png').write_bytes(png)
        # zapis przez plik tymczasowy, żeby przerwanie nie uszkodziło stanu
        temp = STATE_FILE.with_suffix('.tmp')
        temp.write_text(json.dumps({'total': len(tiles), 'boundary': mapping(boundary), 'tiles': done}))
        temp.replace(STATE_FILE)
        print(f'[{index}/{len(todo)}] {tile_id}: {len(done[tile_id])} latarni', flush=True)

    print(f'Gotowe kafle: {len(done)}/{len(tiles)}, latarnie (z powtórzeniami na nakładkach): '
          f'{sum(map(len, done.values()))}, czas: {time.monotonic() - started:.0f} s, błędy: {failed or "brak"}')
    if failed:
        raise SystemExit(1)
