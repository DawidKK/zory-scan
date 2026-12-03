from pathlib import Path

import cv2
import numpy as np

from .config import MIN_DOT, MIN_STROKES


def black_mask(image: np.ndarray) -> np.ndarray:
    """Czarne piksele obrazu BGRA: kreski latarni, reszta warstwy jest czerwona."""
    return ((image[..., 3] >= 60) & (image[..., 2] < 110)).astype(np.uint8)


def red_mask(image: np.ndarray) -> np.ndarray:
    return ((image[..., 3] >= 60) & (image[..., 2] > 150) & (image[..., 1] < 120)).astype(np.uint8)


# Symbol wycięty z kafla WMS (0,2 m/px); przy innej rozdzielczości trzeba wyciąć nowy.
SYMBOL = cv2.imread(str(Path(__file__).with_name('latarnia.png')), cv2.IMREAD_UNCHANGED)


def coverage(mask: np.ndarray, template: np.ndarray) -> np.ndarray:
    """Jaka część pikseli wzorca jest zapalona w masce, dla każdego położenia wzorca."""
    return cv2.matchTemplate(mask, template, cv2.TM_CCORR) / template.sum()


def detect(image: np.ndarray) -> list[tuple[float, float, float]]:
    """Latarnie na obrazie BGRA: (kolumna, wiersz, zgodność kresek), pozycja środka symbolu w pikselach."""
    # Serwer zaokrągla kropkę i kreski osobno, więc kropka bywa przesunięta o 1 px.
    dots = cv2.dilate(coverage(red_mask(image), red_mask(SYMBOL)), np.ones((3, 3)))
    strokes = coverage(black_mask(image), black_mask(SYMBOL))
    scores = np.where((dots >= MIN_DOT) & (strokes >= MIN_STROKES), dots + strokes, 0)
    peaks = (scores > 0) & (scores == cv2.dilate(scores, np.ones((5, 5))))
    half = (SYMBOL.shape[0] - 1) / 2
    return [(float(x + half), float(y + half), min(float(strokes[y, x]), 1.0)) for y, x in np.argwhere(peaks)]
