"""Attack effect sheets -> transparent atlases for the Herdventure.

usage: python3 fx.py [SRC_DIR] [id ...]
  SRC_DIR (default: see paths.py: HERDVENTURE_FX, tools/local.json "fx", else sources/fx) holds
  <id>.jpeg|png: a generated sheet of
  4 columns x 3 rows (travel, impact, skill), effects pointing right, on a flat background
  (magenta works best: no effect colour gets keyed out with it).

Writes art/hd/fx-<id>-<ver>.png and its mirror fx-<id>-l-<ver>.png (cells of CELL px), and
art/fx.js {ver, cell, heroes}. Ids not named keep their last atlas (copied to the new version).

Keying: an effect's glow is the effect's colour mixed with the background, so every pixel is
un-mixed: its alpha is the least that explains it as colour-over-background, and its colour is
taken back out of the mix. Glows stay soft and get no pink fringe. Colours close to the
background (Zed's violet) also count as solid by their distance from it (NEAR).
"""
import glob, json, os, re, shutil, subprocess, sys, tempfile, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slice import read_png, write_png  # noqa: E402
from paths import source  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "..", "art")
OUT = os.path.join(ART, "hd")
COLS, ROWS = 4, 3
CELL = 288          # px per cell in the atlas
INSET = 0.025       # of a cell, cut from every side: the grid lines
NEAR = {"zed"}      # sheets whose colours sit near the background
GREEN = {"yuki", "lumi", "momo", "kit", "bolt"}  # sheets with green in them (no grey-smoke rule)


def bg_colour(px):
    """The commonest colour of the whole sheet, quantised: the flat background (the border can be
    a drawn frame line)."""
    h, w = len(px), len(px[0])
    pts = [px[y][x][:3] for y in range(0, h, 4) for x in range(0, w, 4)]
    seen = {}
    for c in pts:
        q = tuple(v // 16 for v in c)
        seen[q] = seen.get(q, 0) + 1
    q = max(seen, key=seen.get)
    cs = [c for c in pts if tuple(v // 16 for v in c) == q]
    return tuple(sum(c[i] for c in cs) / len(cs) for i in range(3))


def unmix(c, B, near, green):
    # Least alpha that explains c as some colour over the background.
    a = 0.0
    for v, b in zip(c, B):
        if v > b:
            a = max(a, (v - b) / max(1.0, 255 - b))
        elif v < b:
            a = max(a, (b - v) / max(1.0, b))
    if near:
        d = sum((v - b) ** 2 for v, b in zip(c, B)) ** 0.5
        a = max(a, min(1.0, max(0.0, (d - 45) / 85)))
    a = min(1.0, a)
    if a > 0 and not green:
        # Grey (smoke) un-mixes as green over magenta. Where the result comes out green on a sheet
        # with no green in it, the pixel is a neutral: its alpha is how little magenta it holds.
        g = [(v - (1 - a) * b) / a for v, b in zip(c, B)]
        if g[1] > max(g[0], g[2]) + 40:
            m = max(0.0, min(c[0], c[2]) - c[1]) / max(1.0, min(B[0], B[2]) - B[1])
            a = max(a, min(1.0, 1 - m))
    a = (a - 0.07) / 0.93  # JPEG noise around the background stays clear
    if a <= 0.02:
        return (0, 0, 0, 0)
    a = min(1.0, a)
    rgb = tuple(max(0, min(255, round((v - (1 - a) * b) / a))) for v, b in zip(c, B))
    return (*rgb, round(a * 255))


def build(src, ver):
    tmp = tempfile.mktemp(suffix=".png")
    W, H = CELL * COLS, None
    # Scaled so a cell (less its inset) comes out at about CELL px: the un-mixing works on the
    # resampled pixels just as well (a mix of mixes is still a mix).
    sw = int(subprocess.run(["sips", "-g", "pixelWidth", src], capture_output=True, text=True).stdout.split()[-1])
    sh = int(subprocess.run(["sips", "-g", "pixelHeight", src], capture_output=True, text=True).stdout.split()[-1])
    f = (CELL / (1 - 2 * INSET)) * COLS / sw
    tw, th = round(sw * f), round(sh * f)
    subprocess.run(["sips", "-s", "format", "png", "-z", str(th), str(tw), src, "--out", tmp], check=True, capture_output=True)
    w, h, px = read_png(tmp)
    os.remove(tmp)
    # Snapped to pure channels: a flat magenta is (255, 0, 255) give or take JPEG noise.
    B = tuple(255.0 if v > 225 else 0.0 if v < 30 else v for v in bg_colour(px))
    hid = os.path.splitext(os.path.basename(src))[0].lower()
    green = hid in GREEN
    near = hid in NEAR
    cw, ch = w / COLS, h / ROWS
    out = [[(0, 0, 0, 0)] * (CELL * COLS) for _ in range(CELL * ROWS)]
    for r in range(ROWS):
        for c in range(COLS):
            x0 = c * cw + (cw - CELL) / 2
            y0 = r * ch + (ch - CELL) / 2
            for y in range(CELL):
                sy = min(h - 1, max(0, int(y0 + y)))
                row = px[sy]
                dst = out[r * CELL + y]
                for x in range(CELL):
                    sx = min(w - 1, max(0, int(x0 + x)))
                    dst[c * CELL + x] = unmix(row[sx][:3], B, near, green)
    return out


def main():
    args = sys.argv[1:]
    src_dir = source("fx")
    if args and os.path.isdir(os.path.expanduser(args[0])):
        src_dir = os.path.expanduser(args.pop(0))
    only = {a.lower() for a in args}
    if not os.path.isdir(src_dir):
        sys.exit(f"fx: no sheets folder at {src_dir} (pass one, or set it in tools/local.json as \"fx\")")
    ver = time.strftime("%m%d%H%M%S")
    old = {}
    try:
        old = json.loads(re.search(r"export default (\{.*\});", open(os.path.join(ART, "fx.js")).read()).group(1))
    except Exception:
        pass
    heroes = []
    srcs = {os.path.splitext(os.path.basename(p))[0].lower(): p
            for p in glob.glob(os.path.join(src_dir, "*")) if re.search(r"\.(jpe?g|png|webp)$", p, re.I)}
    for hid in sorted(set(srcs) | set(old.get("heroes", []))):
        if hid in srcs and (not only or hid in only):
            print(f"fx: {hid}", flush=True)
            px = build(srcs[hid], ver)
            write_png(os.path.join(OUT, f"fx-{hid}-{ver}.png"), CELL * COLS, CELL * ROWS, px)
            # The mirror for heroes facing left: every cell flipped in place.
            mir = [sum((list(reversed(row[c * CELL:(c + 1) * CELL])) for c in range(COLS)), []) for row in px]
            write_png(os.path.join(OUT, f"fx-{hid}-l-{ver}.png"), CELL * COLS, CELL * ROWS, mir)
            heroes.append(hid)
        elif hid in old.get("heroes", []):
            for side in ("", "-l"):
                a = os.path.join(OUT, f"fx-{hid}{side}-{old['ver']}.png")
                if os.path.exists(a):
                    shutil.copy(a, os.path.join(OUT, f"fx-{hid}{side}-{ver}.png"))
            heroes.append(hid)
    # Old versions go: the app caches pictures by path, so each build has its own names.
    for p in glob.glob(os.path.join(OUT, "fx-*.png")):
        if not p.endswith(f"-{ver}.png"):
            os.remove(p)
    with open(os.path.join(ART, "fx.js"), "w") as f:
        f.write("// Written by tools/fx.py: attack effect atlases (rows: travel, impact, skill; 4 frames each).\n")
        f.write("export default " + json.dumps({"ver": ver, "cell": CELL, "heroes": heroes}) + ";\n")
    print(f"fx: {len(heroes)} atlases, ver {ver}")


if __name__ == "__main__":
    main()
