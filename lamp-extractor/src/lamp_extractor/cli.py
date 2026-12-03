import argparse
from pathlib import Path

import cv2

from .detect import detect
from .export import export
from .harvest import harvest


def run_detect(args: argparse.Namespace) -> None:
    image = cv2.imread(str(args.image), cv2.IMREAD_UNCHANGED)
    if image is None or image.ndim != 3 or image.shape[2] != 4:
        raise SystemExit(f'Nie można wczytać obrazu RGBA: {args.image}')
    lamps = detect(image)
    image[image[..., 3] == 0] = 255
    debug = image[..., :3].copy()
    for x, y, _ in lamps:
        cv2.circle(debug, (round(x), round(y)), 16, (0, 160, 0), 2)
    args.debug.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.debug), debug):
        raise SystemExit(f'Nie można zapisać: {args.debug}')
    print(f'Latarnie: {len(lamps)}, obraz kontrolny: {args.debug}')


def main() -> None:
    parser = argparse.ArgumentParser(prog='lamp-extractor')
    commands = parser.add_subparsers(required=True)
    command = commands.add_parser('detect', help='wykryj latarnie na jednym kaflu PNG')
    command.add_argument('image', type=Path)
    command.add_argument('debug', type=Path, help='gdzie zapisać obraz z zaznaczonymi latarniami')
    command.set_defaults(run=run_detect)
    command = commands.add_parser('harvest', help='pobierz całe miasto i wykryj latarnie (wznawia przerwane pobieranie)')
    command.add_argument('--limit', type=int, help='pobierz najwyżej tyle kafli')
    command.add_argument('--keep-tiles', action='store_true', help='zapisz kafle w data/debug/tiles')
    command.set_defaults(run=lambda args: harvest(args.limit, args.keep_tiles))
    command = commands.add_parser('export', help='zapisz pobrane latarnie do data/lampy_zory.geojson')
    command.set_defaults(run=lambda args: export())
    args = parser.parse_args()
    args.run(args)
