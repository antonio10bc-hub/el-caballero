# Reduce el peso de los PNG del juego (iconos de fichas, caras de reaccion, iconos de interfaz y bolsa) pasandolos a 256 colores con transparencia.
# Uso: python3 tools/optimize_images.py   (necesita Pillow: pip install pillow)
# Se puede repetir sin problema: si un archivo no baja de peso, se deja como estaba.
import glob
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def _glob_rel(pattern):
    return sorted(os.path.relpath(p, ROOT) for p in glob.glob(os.path.join(ROOT, pattern)))


FILES = ['assets/bag.png'] + _glob_rel('assets/tiles/*.png') + _glob_rel('assets/reactions/*.png') + _glob_rel('assets/ui/*.png')
MAX_SIDE = {'assets/bag.png': 320}  # resto: 256 px


def optimize(rel):
    path = os.path.join(ROOT, rel)
    before = os.path.getsize(path)
    im = Image.open(path).convert('RGBA')
    side = MAX_SIDE.get(rel, 256)
    if max(im.size) > side:
        im.thumbnail((side, side), Image.LANCZOS)
    q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    tmp = path + '.tmp'
    q.save(tmp, format='PNG', optimize=True)
    after = os.path.getsize(tmp)
    if after < before:
        os.replace(tmp, path)
        print(f'{rel}: {before // 1024} KB -> {after // 1024} KB')
    else:
        os.remove(tmp)
        print(f'{rel}: ya optimizado ({before // 1024} KB)')


if __name__ == '__main__':
    for rel in sys.argv[1:] or FILES:
        optimize(rel)
