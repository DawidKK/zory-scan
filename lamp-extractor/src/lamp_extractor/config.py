from pathlib import Path

DATA_DIR = Path(__file__).parents[2] / 'data'

WMS_URL = 'https://geoportal.zory.pl/usluga/iip/wms/geodezja'
WFS_URL = 'https://geoportal.zory.pl/usluga/iip/wfs/geodezja'
LAYER = 'siec_elektroenergetyczna_urzadzenia_punkty'
USER_AGENT = 'lamp-extractor'
REQUEST_INTERVAL_S = 1.0

# Wzorzec latarni pasuje tylko do tej rozdzielczości.
PIXEL_M = 0.2
# Limit serwera to 3072 px na bok.
TILE_PX = 3072
# Nakładka musi być większa niż symbol latarni (ok. 3,2 m).
OVERLAP_M = 10

# Jaka część czerwonej kropki i czarnych kresek latarni musi być widoczna (0–1).
MIN_DOT = 0.3
MIN_STROKES = 0.4

# Wykrycia bliższe niż tyle metrów to ta sama latarnia (powtórzenia na nakładkach kafli).
MERGE_M = 1.0
