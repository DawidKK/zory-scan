import cv2
import numpy as np

from lamp_extractor.detect import TEMPLATE, detect


def draw_lamp(image, x, y):
    h, w = TEMPLATE.shape
    image[y:y + h, x:x + w][TEMPLATE > 0] = (0, 0, 0, 255)
    cv2.circle(image, (x + w // 2, y + h // 2), 2, (0, 0, 255, 255), -1)


def test_finds_lamps_and_ignores_other_symbols():
    image = np.zeros((300, 300, 4), np.uint8)
    draw_lamp(image, 50, 60)
    draw_lamp(image, 57, 79)  # sąsiad w odległości ok. 4 m, jak na próbce
    draw_lamp(image, 200, 200)
    cv2.putText(image, 'proj.', (195, 208), cv2.FONT_HERSHEY_PLAIN, 0.8, (0, 0, 255, 255))  # etykieta na latarni
    cv2.circle(image, (150, 100), 2, (0, 0, 255, 255), -1)  # urządzenie „e”
    cv2.putText(image, 'e', (152, 98), cv2.FONT_HERSHEY_PLAIN, 0.8, (0, 0, 255, 255))

    assert sorted((x, y) for x, y, _ in detect(image)) == [(58.5, 68.5), (65.5, 87.5), (208.5, 208.5)]


def test_empty_tile():
    assert detect(np.zeros((100, 100, 4), np.uint8)) == []
