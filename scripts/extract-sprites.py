"""One-off: recover the native pixel grid of each sprite in the old banner (Github.png)
and write it to data/sprites.json as palette + rows. The banner lives in git history (commit c2ef72e):
  git show c2ef72e:Github.png > banner.png && python3 scripts/extract-sprites.py banner.png"""
import json, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC = sys.argv[1] if len(sys.argv) > 1 else "Github.png"
BOXES = {  # found by background-difference projection on the 9447x4724 banner
    "front": (6153, 1033, 6745, 2439), "front34": (6869, 1033, 7440, 2439),
    "side": (7553, 1033, 8091, 2439), "back": (8218, 1033, 8782, 2439),
    "laptop": (6183, 2602, 7086, 3494), "camera": (7229, 2602, 8077, 3494),
    "plant": (8181, 2602, 8787, 3494),
}
PAD = 30

def grid_lines(profile, lo=22, hi=34):
    n = len(profile)
    # start at the strongest edge in the first window, walk both ways
    start = int(np.argmax(profile[: hi * 2]))
    lines = [start]
    while lines[-1] + lo < n:
        a, b = lines[-1] + lo, min(n - 1, lines[-1] + hi)
        lines.append(a + int(np.argmax(profile[a : b + 1])))
    while lines[0] - lo > 0:
        a, b = max(0, lines[0] - hi), lines[0] - lo
        lines.insert(0, a + int(np.argmax(profile[a : b + 1])))
    return lines

im = np.asarray(Image.open(SRC).convert("RGB")).astype(int)
bg = im[50, 50]
out = {}
for name, (x0, y0, x1, y1) in BOXES.items():
    c = im[y0 - PAD : y1 + PAD + 1, x0 - PAD : x1 + PAD + 1]
    gx = np.abs(np.diff(c, axis=1)).sum(2).sum(0).astype(float)
    gy = np.abs(np.diff(c, axis=0)).sum(2).sum(1).astype(float)
    xs, ys = grid_lines(gx), grid_lines(gy)
    cells = []
    for j in range(len(ys) - 1):
        row = []
        for i in range(len(xs) - 1):
            ax, bx, ay, by = xs[i], xs[i + 1], ys[j], ys[j + 1]
            mx, my = (bx - ax) // 4, (by - ay) // 4
            patch = c[ay + my : by - my, ax + mx : bx - mx].reshape(-1, 3)
            col = np.median(patch, axis=0)
            row.append(None if np.abs(col - bg).sum() < 45 else tuple(int(v) for v in col))
        cells.append(row)
    # trim empty border rows/cols
    while cells and all(v is None for v in cells[0]): cells.pop(0)
    while cells and all(v is None for v in cells[-1]): cells.pop()
    while all(r[0] is None for r in cells): cells = [r[1:] for r in cells]
    while all(r[-1] is None for r in cells): cells = [r[:-1] for r in cells]
    out[name] = cells

# shared palette: merge near colours across all sprites
cols = [v for s in out.values() for r in s for v in r if v]
palette = []
def nearest(v):
    for k, p in enumerate(palette):
        if sum(abs(a - b) for a, b in zip(v, p)) < 34: return k
    palette.append(v); return len(palette) - 1
sprites = {}
for name, cells in out.items():
    sprites[name] = [[-1 if v is None else nearest(v) for v in r] for r in cells]
hexes = ["#%02x%02x%02x" % p for p in palette]
json.dump({"source": SRC + " (9447x4724, 2025 banner)", "palette": hexes, "sprites": sprites},
          open("data/sprites.json", "w"), separators=(",", ":"))
for n, s in sprites.items(): print(n, len(s[0]), "x", len(s))
print("palette", len(hexes))
