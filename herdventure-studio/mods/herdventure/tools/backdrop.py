"""Sky and ocean tiles that fill the world around the island, at any panel shape.

usage (from build.py): make(island_png, out_dir, ver, horizon, cutout, sky_src=None, ocean_src=None) -> meta

- Given sky/ocean pictures (generated repeating patterns), one repeat is found by
  autocorrelation and cut out at the island's scale (a mirrored 2x2 copy if none is found).
- Without them, the tiles are drawn here: colours sampled from the island picture's own
  sky (above the horizon, at the far left and right) and sea (below it), with stars,
  speckle and wave dashes in the same chunky 4 px pixels.
- An island picture that still has its sky and sea (not a cutout) gets its border faded
  to transparent, so its own sky and sea melt into the tiles.
"""
import os, random, subprocess, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slice import read_png, write_png  # noqa: E402

TILE = 256   # px; the island picture's pixels, so 64 art px
PIX = 4      # the chunky pixel size of the generated art


def load_scaled(path, side):
    tmp = tempfile.mktemp(suffix=".png")
    subprocess.run(["sips", "-s", "format", "png", "-z", str(side), str(side), path, "--out", tmp], check=True, capture_output=True)
    try:
        return read_png(tmp)
    finally:
        os.remove(tmp)


def mirror_tile(px, side):
    """2x2 mirrored copy, scaled back to `side`: seamless whatever the picture."""
    big = [row + list(reversed(row)) for row in px]
    big = big + list(reversed(big))
    return [[big[y * 2][x * 2] for x in range(side)] for y in range(side)]


def average(px, box, skip_bright=True, fallback=(30, 48, 110)):
    x0, y0, x1, y1 = box
    cs = [px[y][x] for y in range(y0, y1) for x in range(x0, x1) if len(px[y][x]) < 4 or px[y][x][3] > 200]
    if len(cs) < 16:
        return fallback  # a cutout island: nothing there to sample
    if skip_bright:
        lum = sorted(sum(c[:3]) for c in cs)
        cut = lum[int(len(lum) * 0.7)]
        cs = [c for c in cs if sum(c[:3]) <= cut]
    n = len(cs) or 1
    return tuple(sum(c[i] for c in cs) // n for i in range(3))


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


def blocks(n, draw):
    """An n x n art-pixel grid drawn by draw(x, y) -> colour, upscaled to TILE px."""
    grid = [[draw(x, y) for x in range(n)] for y in range(n)]
    return [[grid[y // PIX][x // PIX] + (255,) for x in range(TILE)] for y in range(TILE)]


def sky_tile(base, rnd):
    n = TILE // PIX
    stars = {}
    for _ in range(14):
        stars[(rnd.randrange(n), rnd.randrange(n))] = rnd.choice([(255, 255, 255), (220, 214, 255), (255, 240, 210)])
    noise = [[rnd.random() for _ in range(n)] for _ in range(n)]
    def draw(x, y):
        if (x, y) in stars:
            return stars[(x, y)]
        f = 0.94 + noise[y][x] * 0.1
        return shade(base, f)
    return blocks(n, draw)


def ocean_tile(base, rnd):
    n = TILE // PIX
    light, dark = shade(base, 1.45), shade(base, 0.82)
    waves = set()
    for _ in range(22):
        x, y, w = rnd.randrange(n), rnd.randrange(n), rnd.choice([2, 3, 4])
        for i in range(w):
            waves.add(((x + i) % n, y))
    noise = [[rnd.random() for _ in range(n)] for _ in range(n)]
    def draw(x, y):
        if (x, y) in waves:
            return light
        return dark if noise[y][x] < 0.18 else shade(base, 0.96 + noise[y][x] * 0.08)
    return blocks(n, draw)


def fade_edges(px, w, h, border):
    """Alpha ramps to 0 over `border` px on every side (smoothstep)."""
    for y in range(h):
        for x in range(w):
            d = min(x, y, w - 1 - x, h - 1 - y)
            if d < border:
                t = d / border
                a = int(255 * t * t * (3 - 2 * t))
                r, g, b, a0 = px[y][x]
                px[y][x] = (r, g, b, min(a0, a))


def period(px, w, h, axis):
    """Smallest repeat of a pattern picture along x (axis 0) or y (1), or None."""
    g = [[sum(c[:3]) for c in row] for row in px]
    n = w if axis == 0 else h
    best = []
    for d in range(n // 8, n - n // 6):
        diff = cnt = 0
        for y in range(0, h - (d if axis else 0), 2):
            for x in range(0, w - (0 if axis else d), 2):
                diff += abs(g[y][x] - (g[y][x + d] if axis == 0 else g[y + d][x])); cnt += 1
        best.append((diff / cnt, d))
    lo = min(best)[0]
    base = sum(v for v, _ in best) / len(best)
    if lo > base * 0.45:
        return None
    return min(d for v, d in best if v <= lo * 1.25 + 2)


def pattern_tile(src, scale, out):
    """One seamless repeat of a generated pattern picture, at island scale; [w, h] in island px."""
    sw = int(subprocess.run(["sips", "-g", "pixelWidth", src], capture_output=True, text=True).stdout.split()[-1])
    sh = int(subprocess.run(["sips", "-g", "pixelHeight", src], capture_output=True, text=True).stdout.split()[-1])
    small = 256
    sw2, sh2, spx = load_scaled_keep(src, small)
    px_, py_ = period(spx, sw2, sh2, 0), period(spx, sw2, sh2, 1)
    tw = round((px_ or sw2) * sw / sw2)
    th = round((py_ or sh2) * sh / sh2)
    tmp = tempfile.mktemp(suffix=".png")
    subprocess.run(["sips", "-s", "format", "png", "-c", str(th), str(tw), "--cropOffset", "0", "0", src, "--out", tmp], check=True, capture_output=True)
    w, h, px = read_png(tmp)
    os.remove(tmp)
    if not (px_ and py_):
        # No clean repeat found: a mirrored 2x2 copy always tiles.
        px = [row + list(reversed(row)) for row in px]
        px = px + list(reversed(px))
        w, h = w * 2, h * 2
    # Small repeats are copied up to ~1024 px a side: fewer images for the mod to lay out.
    nx, ny = max(1, 1024 // w), max(1, 1024 // h)
    if nx > 1 or ny > 1:
        px = [row * nx for row in px] * ny
        w, h = w * nx, h * ny
    write_png(out, w, h, px)
    return [round(w * scale, 2), round(h * scale, 2)]


def load_scaled_keep(path, side):
    tmp = tempfile.mktemp(suffix=".png")
    subprocess.run(["sips", "-s", "format", "png", "-Z", str(side), path, "--out", tmp], check=True, capture_output=True)
    try:
        return read_png(tmp)
    finally:
        os.remove(tmp)


def make(island_png, out_dir, ver, horizon, cutout, sky_src=None, ocean_src=None, scale=1.0):
    """scale: island output px per source px (sky and ocean come from the same generator)."""
    w, h, px = read_png(island_png)
    rnd = random.Random(7)
    hy = int(h * horizon)
    meta = {"horizon": horizon}
    for name in (
        ("sky", sky_src, sky_tile, (0, int(hy * 0.25), max(8, w // 20), int(hy * 0.85)), (28, 22, 64)),
        ("ocean", ocean_src, ocean_tile, (0, hy + (h - hy) // 4, max(8, w // 20), h - 4), (30, 48, 110)),
    ):
        name, src, gen, box, fallback = name
        out = os.path.join(out_dir, f"{name}-{ver}.png")
        if src:
            meta[name] = pattern_tile(src, scale, out)
        else:
            write_png(out, TILE, TILE, gen(average(px, box, fallback=fallback), rnd))
            meta[name] = [TILE, TILE]
    # Base colours (stars and wave crests left out) for the soft horizon the mod draws between them.
    for name in ("sky", "ocean"):
        tw, th, tp = read_png(os.path.join(out_dir, f"{name}-{ver}.png"))
        rows = tp[-max(1, th // 8):] if name == "sky" else tp
        cs = sorted((c for r in rows for c in r), key=lambda c: sum(c[:3]))[: max(1, tw * len(rows) * 6 // 10)]
        meta[f"{name}Base"] = "#%02x%02x%02x" % tuple(sum(c[i] for c in cs) // len(cs) for i in range(3))
    if not cutout:
        fade_edges(px, w, h, max(24, min(w, h) // 14))
        write_png(island_png, w, h, px)
    return meta
