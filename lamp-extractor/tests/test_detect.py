import cv2
import numpy as np

from lamp_extractor.detect import SYMBOL, detect


def tile(*lamps):
    image = np.zeros((300, 300, 4), np.uint8)
    h, w = SYMBOL.shape[:2]
    for x, y in lamps:  # lewy górny róg symbolu
        visible = SYMBOL[..., 3] >= 60
        image[y:y + h, x:x + w][visible] = SYMBOL[visible]
    return image


def found(image):
    return sorted((x - 8.5, y - 8.5) for x, y, _ in detect(image))


def test_ignores_other_symbols_and_labels():
    image = tile((50, 60), (200, 200))
    cv2.circle(image, (150, 100), 2, (0, 0, 255, 255), -1)  # urządzenie „e”
    cv2.putText(image, 'proj.', (210, 206), cv2.FONT_HERSHEY_PLAIN, 0.8, (0, 0, 255, 255))  # zasłania część latarni
    assert found(image) == [(50, 60), (200, 200)]


def test_no_ghost_between_lamps_in_a_row():
    lamps = [(100, y) for y in range(20, 260, 20)]
    assert found(tile(*lamps)) == lamps


def test_very_dense_row():
    lamps = [(100 + 2 * i, 40 + 7 * i) for i in range(8)]  # co ok. 1,5 m, kreski nachodzą na siebie
    assert found(tile(*lamps)) == lamps


def test_empty_tile():
    assert detect(np.zeros((100, 100, 4), np.uint8)) == []
