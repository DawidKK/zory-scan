from pathlib import Path

import cv2
import numpy as np

from .config import MATCH_THRESHOLD

# Maska czarnych kresek latarni wycięta z kafla WMS (0,2 m/px); przy innej rozdzielczości trzeba wyciąć nową.
TEMPLATE = cv2.imread(str(Path(__file__).with_name('latarnia.png')), cv2.IMREAD_GRAYSCALE)


def black_mask(image: np.ndarray) -> np.ndarray:
    """Czarne piksele obrazu BGRA. Reszta warstwy jest czerwona, więc zostają tylko kreski latarni."""
    return ((image[..., 3] >= 60) & (image[..., 2] < 110)).astype(np.uint8) * 255


def detect(image: np.ndarray) -> list[tuple[float, float, float]]:
    """Latarnie na obrazie BGRA: (kolumna, wiersz, zgodność), pozycja środka symbolu w pikselach."""
    scores = cv2.matchTemplate(black_mask(image), TEMPLATE, cv2.TM_CCOEFF_NORMED)
    peaks = (scores >= MATCH_THRESHOLD) & (scores == cv2.dilate(scores, np.ones((9, 9))))
    half = (TEMPLATE.shape[0] - 1) / 2
    return [(float(x + half), float(y + half), float(scores[y, x])) for y, x in np.argwhere(peaks)]
