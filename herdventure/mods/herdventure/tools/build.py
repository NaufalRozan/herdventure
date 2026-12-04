"""Build the HD art of Herdventure from generated sheets, as tools/recipe.json describes.

usage: python3 build.py [RECIPE] [--only=hero,hero]   (--only: rebuild just those, keep the rest)

recipe: { src, cell, height, heroes: { id: { file, cols, rows, crop?, pattern?, walk? } },
          boss: { file, cols, rows, cell, height }, island: { file } }
Each hero becomes art/hd/<id>-<ver>.png (+ -l mirrored, + -walk: from its `walk` sheet
when given, else its idle row and the same mirrored). The boss becomes slime-king-<ver>.png,
the island island-<ver>.png, with sky-<ver>.png and ocean-<ver>.png tiles around it
(backdrop.py; island: { file, width?, cutout?, horizon (0-1 of its height), sky?, ocean? }).
A hero's `walk` may also be {"right": row, "left": row}: walk rows inside its own sheet
(a negative row is used mirrored), with rows 0-5 the usual ones.
art/hd.js gets the new version; the mod picks it up live.
"""
import glob, json, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "..", "art")
HD = os.path.join(ART, "hd")
sys.path.insert(0, HERE)
from slice import read_png, write_png, pack  # noqa: E402
from paths import source  # noqa: E402


def slice_(src, out, cols, rows, *extra):
    subprocess.run([sys.executable, os.path.join(HERE, "slice.py"), src, out, str(cols), str(rows), "--grid", *extra], check=True)


def walk_from_idle(atlas, out):
    w, h, px = read_png(atlas)
    c = w // 4
    rows = [list(r) for r in px[:c]]
    rows += [sum((list(reversed(px[y][f * c:(f + 1) * c])) for f in range(4)), []) for y in range(c)]
    write_png(out, w, 2 * c, rows)


def _sig(px, x0, y0, c, flip=False, n=24):
    """Head and body (upper 60% of the figure), sampled n x n inside its box: what shows its facing."""
    ys = [y for y in range(y0, y0 + c) if any(px[y][x][3] > 0 for x in range(x0, x0 + c))]
    xs = [x for x in range(x0, x0 + c) if any(px[y][x][3] > 0 for y in range(y0, y0 + c))]
    if not ys:
        return None
    top, bot, l, r = min(ys), max(ys), min(xs), max(xs)
    out = []
    for j in range(n):
        y = top + int(j * (bot - top) * 0.6 / n)
        for i in range(n):
            x = l + int(i * (r - l) / n)
            p = px[y][r - (x - l) if flip else x]
            out.append(p[:3] if p[3] > 0 else (0, 0, 0))
    return out


def _d(a, b):
    return sum(abs(p[k] - q[k]) for p, q in zip(a, b) for k in range(3))


def fix_walk_facing(path):
    """Generated walk rows sometimes turn some frames the other way (Momo: 2 and 2, Bram: 1 and 3).
    Each frame facing against its row's majority (frame 0's side on a tie) is mirrored; the left row
    is mirrored whole if it ends up facing the same way as the right one."""
    w, h, px = read_png(path)
    c = w // 4
    def flip_cell(f, row):
        for y in range(row * c, (row + 1) * c):
            px[y][f * c:(f + 1) * c] = list(reversed(px[y][f * c:(f + 1) * c]))
    fixed = []
    for row in range(h // c):
        sig = [_sig(px, f * c, row * c, c) for f in range(4)]
        if any(s is None for s in sig):
            continue
        mir = [_sig(px, f * c, row * c, c, True) for f in range(4)]
        # pairwise: does frame f face like frame g?
        same = lambda f, g: _d(sig[f], sig[g]) <= _d(mir[f], sig[g])
        side = [same(f, 0) for f in range(4)]
        keep = side.count(True) >= side.count(False)
        for f in range(4):
            if side[f] != keep:
                flip_cell(f, row); fixed.append((row, f))
    if h // c >= 2:
        a, b, bm = _sig(px, 0, 0, c), _sig(px, 0, c, c), _sig(px, 0, c, c, True)
        if a and b and _d(b, a) < _d(bm, a):
            for f in range(4):
                flip_cell(f, 1)
            fixed.append((1, "all"))
    if fixed:
        write_png(path, w, h, px)
    return fixed


def _legs(cl, c, n=24):
    """The lowest 30% of a figure as an alpha mask (cell coordinates, not stretched)."""
    ys = [y for y in range(c) if any(p[3] > 0 for p in cl[y])]
    top, bot = min(ys), max(ys)
    t = bot - int((bot - top) * 0.3)
    return [1 if cl[t + int(j * (bot - t) / n)][c // 6 + int(i * (2 * c // 3) / n)][3] > 0 else 0
            for j in range(n) for i in range(n)]


def _passing(cl, c, legs=0.2, squeeze=0.55, bob=0.025):
    """The middle of a step made from a stride frame: legs pulled together, the body a little higher."""
    ys = [y for y in range(c) if any(p[3] > 0 for p in cl[y])]
    top, bot = min(ys), max(ys)
    H = bot - top
    t = bot - int(H * legs)
    feet = [x for y in range(bot - int(H * 0.06), bot + 1) for x in range(c) if cl[y][x][3] > 0]
    fl, fr = min(feet) - 4, max(feet) + 4
    mid = (fl + fr) / 2
    lift = max(1, int(H * bob))
    out = [[(0, 0, 0, 0)] * c for _ in range(c)]
    for y in range(c):
        yy = y - lift
        if not 0 <= yy < c:
            continue
        for x in range(c):
            sx = x
            if y >= t and fl <= x <= fr:
                k = 1 - (1 - squeeze) * ((y - t) / max(1, bot - t))  # 1 at the hips, `squeeze` at the soles
                sx = round(mid + (x - mid) / k)
                if not fl <= sx <= fr:
                    continue
            out[yy][x] = cl[y][sx]
    return out


def make_gait(path, keep=300):
    """A walk that steps. Generated walk rows are often four near-identical strides (the figure slides):
    then the two most different strides (right row, and the left row mirrored) each get a made-up
    passing frame: stride A, passing, stride B, passing. A row that already steps (score >= keep:
    the legs move every frame and every other frame matches) stays as drawn. The left row becomes
    the right one mirrored."""
    w, h, px = read_png(path)
    c = w // 4
    if h // c < 2:
        return None
    cell = lambda f, row, flip=False: [list(reversed(r[f * c:(f + 1) * c])) if flip else r[f * c:(f + 1) * c]
                                       for r in px[row * c:(row + 1) * c]]
    right = [cell(f, 0) for f in range(4)]
    cand = right + [cell(f, 1, True) for f in range(4)]
    L = [_legs(x, c) for x in cand]
    ld = lambda a, b: sum(p != q for p, q in zip(L[a], L[b]))
    score = sum(min(ld(i, (i + 1) % 4), 120) - 0.3 * ld(i, (i + 2) % 4) for i in range(4))
    if score >= keep:
        seq = right
        how = "kept"
    else:
        # Most different legs, but the same body (a frame turned to the front would jump out).
        sig = [_sig([r for r in x], 0, 0, c) for x in cand]
        bd = lambda i, j: _d(sig[i], sig[j]) / (255 * 3)
        a, b = max(((i, j) for i in range(8) for j in range(i + 1, 8)), key=lambda p: ld(*p) - bd(*p))
        seq = [cand[a], _passing(cand[a], c), cand[b], _passing(cand[b], c)]
        how = f"made from {a},{b}"
    rows = [sum((s[y] for s in seq), []) for y in range(c)]
    rows += [sum((list(reversed(s[y])) for s in seq), []) for y in range(c)]
    write_png(path, w, 2 * c, rows)
    return f"{how} (score {score:.0f})"


def split_sheet(full, main, mirror, walk, rows):
    """Rows 0-5 of a full sheet become the atlas (+ its mirror); the walk rows the walk sheet."""
    w, h, px = read_png(full)
    c = w // 4
    flip = lambda rs: [sum((list(reversed(r[f * c:(f + 1) * c])) for f in range(4)), []) for r in rs]
    band = lambda n: [list(r) for r in px[n * c:(n + 1) * c]]
    top = sum((band(n) for n in range(6)), [])
    write_png(main, w, 6 * c, top)
    write_png(mirror, w, 6 * c, flip(top))
    pick = lambda n: band(n) if n >= 0 else flip(band(-n))
    write_png(walk, w, 2 * c, pick(rows["right"]) + pick(rows["left"]))
    fix_walk_facing(walk)
    make_gait(walk)


def build_hero(i, r, src, cell, height, ver):
    """One hero's atlas, mirror and walk sheet, as art/hd/<id>[-l|-walk]-<ver>.png."""
    f = os.path.join(src, r["file"])
    extra = ["--cell", str(cell), "--height", str(height)]
    if r.get("crop"): extra += ["--crop", r["crop"]]
    if r.get("pattern"): extra += ["--pattern", r["pattern"]]
    if isinstance(r.get("walk"), dict):
        # Walk rows inside the sheet: {"right": row, "left": row}, a negative row = mirrored.
        full = os.path.join(HD, f"{i}-all-{ver}.png")
        slice_(f, full, r["cols"], r["rows"], *extra)
        split_sheet(full, os.path.join(HD, f"{i}-{ver}.png"), os.path.join(HD, f"{i}-l-{ver}.png"),
                    os.path.join(HD, f"{i}-walk-{ver}.png"), r["walk"])
        os.remove(full)
        if r.get("dropGreen"):
            # Left-over green-screen shadow under the feet (Bolt): strongly green pixels go.
            for out in (f"{i}-{ver}.png", f"{i}-l-{ver}.png", f"{i}-walk-{ver}.png"):
                pw, ph, pp = read_png(os.path.join(HD, out))
                write_png(os.path.join(HD, out), pw, ph, [[(0, 0, 0, 0) if q[3] and q[1] > q[0] + 45 and q[1] > q[2] + 45 else q for q in row] for row in pp])
        return
    slice_(f, os.path.join(HD, f"{i}-{ver}.png"), r["cols"], r["rows"], *extra, "--mirror", os.path.join(HD, f"{i}-l-{ver}.png"))
    if r.get("walk"):
        slice_(os.path.join(src, r["walk"]), os.path.join(HD, f"{i}-walk-{ver}.png"), 4, 2, "--cell", str(cell), "--height", str(height), "--ref", "all")
    else:
        walk_from_idle(os.path.join(HD, f"{i}-{ver}.png"), os.path.join(HD, f"{i}-walk-{ver}.png"))


def previous():
    try:
        t = open(os.path.join(ART, "hd.js")).read()
        return json.loads(t[t.index("{"): t.rindex("}") + 1])
    except Exception:
        return None


def carry(prev, ver, names):
    """Copies the previous build's files for these names (hero ids, or file prefixes) to the new version."""
    for n in names:
        for p in glob.glob(os.path.join(HD, f"{n}-*{prev['ver']}*.png")):
            base = os.path.basename(p)
            if base.split(prev["ver"])[0].rstrip("-").replace("-l", "").replace("-walk", "") != n:
                continue
            shutil.copy(p, os.path.join(HD, base.replace(prev["ver"], ver)))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--only")]
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv[1:] if a.startswith("--only=")), None)
    recipe = json.load(open(args[0] if args else os.path.join(HERE, "recipe.json")))
    src = source("src", recipe)
    cell, height = recipe.get("cell", 160), recipe.get("height", 112)
    ver = time.strftime("%m%d%H%M%S")
    os.makedirs(HD, exist_ok=True)
    # The attack effect atlases (fx-*) are tools/fx.py's, with their own version: not ours to copy or remove.
    old = [p for p in glob.glob(os.path.join(HD, "*.png")) if not os.path.basename(p).startswith("fx-")]
    prev = previous()
    if only:
        # --only=pip,kit: just these heroes; everything else is the previous build under the new version
        # (the app caches pictures by path, so every file gets the new name).
        if not prev:
            sys.exit("no previous build to add to")
        for p in old:
            shutil.copy(p, p.replace(prev["ver"], ver))
        heroes = list(prev["heroes"])
        for i in only:
            r = recipe["heroes"][i]
            build_hero(i, r, src, cell, height, ver)
            if i not in heroes:
                heroes.append(i)
        island = dict(prev["island"] or {})
        for k in ("oceanFile", "skyFile"):
            if island.get(k): island[k] = island[k].replace(prev["ver"], ver)
        for p in old:
            os.remove(p)
        meta = {**prev, "ver": ver, "heroes": heroes, "island": island or None}
        open(os.path.join(ART, "hd.js"), "w").write(
            "// Written by tools/build.py: heroes that have generated (HD) art.\nexport default " + json.dumps(meta) + ";\n")
        print("built", only, "->", ver)
        return
    heroes = []
    for i, r in recipe.get("heroes", {}).items():
        if not os.path.exists(os.path.join(src, r["file"])):
            # Its picture is gone: keep what the last build made of it rather than dropping the hero.
            if prev and i in prev.get("heroes", []):
                carry(prev, ver, [i]); heroes.append(i)
                print("kept", i, "(no", r["file"] + ")")
            else:
                print("skip", i, "(no", r["file"] + ")")
            continue
        build_hero(i, r, src, cell, height, ver)
        heroes.append(i)
    boss = None
    b = recipe.get("boss")
    if b and os.path.exists(os.path.join(src, b["file"])):
        slice_(os.path.join(src, b["file"]), os.path.join(HD, f"slime-king-{ver}.png"), b["cols"], b["rows"],
               "--cell", str(b["cell"]), "--height", str(b["height"]), "--mirror", os.path.join(HD, f"slime-king-l-{ver}.png"))
        boss = {"cell": b["cell"], "base": b["cell"] - b["cell"] // 20, "fig": b["height"]}
    island = None
    isl = recipe.get("island")
    if isl and os.path.exists(os.path.join(src, isl["file"])):
        out = os.path.join(HD, f"island-{ver}.png")
        size = ["-Z", str(isl["width"])] if isl.get("width") else []
        subprocess.run(["sips", "-s", "format", "png", *size, os.path.join(src, isl["file"]), "--out", out], check=True, capture_output=True)
        sw = int(subprocess.run(["sips", "-g", "pixelWidth", os.path.join(src, isl["file"])], capture_output=True, text=True).stdout.split()[-1])
        pack(out)
        w, h, px = read_png(out)
        if isl.get("cutout"):
            # A separate island: transparent or flat-colour background keyed out.
            from slice import key
            fg = key(w, h, px, lines=False)
            write_png(out, w, h, [[c if fg[y][x] else (0, 0, 0, 0) for x, c in enumerate(row)] for y, row in enumerate(px)])
        from backdrop import make
        opt = lambda k: os.path.join(src, isl[k]) if isl.get(k) and os.path.exists(os.path.join(src, isl[k])) else None
        island = {"w": w, "h": h, **make(out, HD, ver, isl.get("horizon", 0.7), bool(isl.get("cutout")), opt("sky"), opt("ocean"), w / sw)}
    for p in old:
        os.remove(p)
    meta = {"ver": ver, "cell": cell, "base": cell - cell // 20, "fig": height, "heroes": heroes, "boss": boss, "island": island}
    open(os.path.join(ART, "hd.js"), "w").write(
        "// Written by tools/build.py: heroes that have generated (HD) art.\nexport default " + json.dumps(meta) + ";\n")
    print("built", meta)


if __name__ == "__main__":
    main()
