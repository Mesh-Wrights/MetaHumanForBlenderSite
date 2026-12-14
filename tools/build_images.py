"""Turn the raw renders, captures and illustrations into the site's WebP files.

python tools/build_images.py <renders dir> <ui captures dir> <illustrations dir>
Illustrations: bench_wall, bench_table, bench_monitor, bench_maquette, bench_jar, garment, hair, armature.
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

REN, UI, ART = map(Path, sys.argv[1:4])
OUT = Path(__file__).resolve().parents[1] / "src" / "img"


def save(im, name, q=82, size=None):
    if size:
        im = im.resize(size, Image.LANCZOS)
    p = OUT / name
    p.parent.mkdir(parents=True, exist_ok=True)
    im.save(p, "WEBP", quality=q, method=6, alpha_quality=90)
    return p.stat().st_size


def clean(im, keep=0.002):
    """Drop stray specks: keep only the alpha islands bigger than `keep` of the picture."""
    a = np.asarray(im.convert("RGBA")).copy()
    al = a[..., 3]
    al[al < 14] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats((al > 60).astype(np.uint8), connectivity=8)
    good = np.isin(lab, [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > keep * al.size])
    good = cv2.dilate(good.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    al[~good] = 0
    a[al == 0] = 0
    return Image.fromarray(a, "RGBA")


total = 0
# hero: one full picture, plus the two parts of the face that move
base = Image.open(REN / "hero/base.png").convert("RGBA")
# the picture at rest has a light smile: put together the way home.js does it, so nothing jumps when it takes over
low = np.asarray(Image.open(REN / "hero/l_6_0.png").convert("RGBA")).astype(float)[:429]
top = np.asarray(Image.open(REN / "hero/u_2_4.png").convert("RGBA")).astype(float)[:310]
b = np.asarray(base).astype(float)


def over(x, y, im, weight):
    """Premultiplied 'over' of im, its alpha times a weight per row."""
    h, w = im.shape[:2]
    part = b[y:y + h, x:x + w]
    a = im[..., 3:] / 255 * weight[:, None, None]
    pa = part[..., 3:] / 255
    out = a + pa * (1 - a)
    part[..., :3] = (im[..., :3] * a + part[..., :3] * pa * (1 - a)) / np.maximum(out, 1e-6)
    part[..., 3:] = out * 255


rows = np.arange(429)
b[531:531 + 399, 440:1000] = 0
over(440, 531, low, np.clip((429 - rows) / 30, 0, 1))
over(440, 300, top, np.clip((306 - np.arange(310)) / 70, 0, 1))
base = Image.fromarray(b.round().clip(0, 255).astype(np.uint8), "RGBA")
total += save(base, "hero/base.webp", 84)
for f in sorted((REN / "hero").glob("[ul]_*.png")):
    im = Image.open(f)
    im = im.crop((0, 0, 560, 310 if f.name[0] == "u" else 429))
    total += save(im, f"hero/{f.stem}.webp", 56)          # over a hundred of them load with the page
for i in range(18):                                        # from rest to the smile; the page plays them back too
    total += save(Image.open(REN / f"turn/{i:02d}.png"), f"turn/{i:02d}.webp", 72, (720, 800))
for on in ("on", "off"):
    for i in range(20):
        total += save(Image.open(REN / f"arm/{on}_{i:02d}.png"), f"arm/{on}_{i:02d}.webp", 60)
print("renders", total // 1024, "KB")

# the bench, in planes. Cropped planes record where they sit, in percent of the 16:9 frame.
wall = Image.open(ART / "bench_wall.jpeg").convert("RGB")
print("wall", save(wall, "bench/wall.webp", 78, (1920, 1080)) // 1024)
W, H = wall.size
for n in ("table", "monitor", "maquette", "jar"):
    im = clean(Image.open(ART / f"bench_{n}.png"))
    x0, y0, x1, y1 = im.getchannel("A").getbbox()
    cut = im.crop((x0, y0, x1, y1))
    if n == "monitor":
        g = np.asarray(cut).astype(int)
        grey = (np.abs(g[..., :3] - 74).max(2) < 12) & (g[..., 3] > 200)
        ys = np.nonzero(grey.mean(1) > .6)[0]
        xs = np.nonzero(grey[ys.min():ys.max()].mean(0) > .6)[0]
        print("screen %", [round(100 * float(v), 3) for v in ((x0 + xs.min()) / W, (y0 + ys.min()) / H,
                                                      (xs.max() + 1 - xs.min()) / W, (ys.max() + 1 - ys.min()) / H)])
    s = 1920 / W if n == "table" else 1
    size = (round(cut.width * s), round(cut.height * s))
    print(n, "left/top/width %", [round(100 * float(v), 3) for v in (x0 / W, y0 / H, (x1 - x0) / W)], size,
          save(cut, f"bench/{n}.webp", 82, size) // 1024, "KB")
for n in ("garment", "hair", "armature"):
    im = clean(Image.open(ART / f"{n}.png"), .0004 if n == "hair" else .002)
    im = im.crop(im.getchannel("A").getbbox())
    h = 1400
    w = round(im.width * h / im.height)
    print(n, (w, h), save(im, f"art/{n}.webp", 82, (w, h)) // 1024, "KB")
for f in sorted(UI.glob("ui_*.png")):
    if f.stem in ("ui_expr", "ui_face"):
        print(f.stem, save(Image.open(f).convert("RGB"), f"ui/{f.stem[3:]}.webp", 86) // 1024, "KB")
