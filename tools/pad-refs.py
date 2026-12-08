"""Margozott (padded) faji referencia-lapok készítése a nyers képekből.

A `packs/species/*.png` érintetlen marad; a fehér margós változat a
`packs/species/padded/` mappába kerül, és a generálás azt használja.
Futtatás (fejlesztői gépen, Pillow-val):
    python tools/pad-refs.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'packs' / 'species'
OUT = ROOT / 'padded'
OUT.mkdir(exist_ok=True)

for src in sorted(ROOT.glob('*.png')):
    img = Image.open(src).convert('RGB')
    w, h = img.size
    top = int(h * 0.35)
    bottom = int(h * 0.12)
    height = h + top + bottom
    # A kimenet 2:3; a keskeny referenciát oldalt feltöltjük, hogy ne szélességre nagyítson.
    width = max(w + 2 * int(w * 0.15), int(height * 2 / 3))
    side = (width - w) // 2
    canvas = Image.new('RGB', (width, h + top + bottom), (255, 255, 255))
    canvas.paste(img, (side, top))
    canvas.save(OUT / src.name)
    print(src.name, '->', canvas.size)
