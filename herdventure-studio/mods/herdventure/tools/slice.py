"""Turn a generated sprite sheet (any size, flat green background) into a clean atlas.

usage: python3 slice.py SRC OUT.png COLS ROWS [--cell 128] [--height 108] [--ref REF.png]

- Converts SRC with sips (PNG/JPG/WebP), keys out the background colour flood-filled from
  the border (plus anything very close to it), and removes green spill on the edges.
- Finds the rows and columns from gaps in the artwork (falls back to an equal grid).
- Scales every frame by one factor so the median idle figure is --height px tall
  (with --ref: the same scale as the figures in an atlas made before, for walk sheets).
- Puts each figure's feet on one baseline and centres it on its feet.
"""
import os, shutil, struct, subprocess, sys, tempfile, zlib
from collections import deque


def read_png(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    i, idat, plte, trns = 8, b"", None, None
    while i < len(data):
        n = struct.unpack(">I", data[i:i + 4])[0]
        t, d = data[i + 4:i + 8], data[i + 8:i + 8 + n]
        if t == b"IHDR":
            w, h, depth, ctype, _, _, inter = struct.unpack(">IIBBBBB", d)
        elif t == b"PLTE":
            plte = d
        elif t == b"tRNS":
            trns = d
        elif t == b"IDAT":
            idat += d
        i += 12 + n
    assert depth == 8 and inter == 0, f"unsupported PNG (depth {depth}, interlace {inter})"
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    raw = zlib.decompress(idat)
    stride = w * ch
    out, prev, pos = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[pos]; line = bytearray(raw[pos + 1:pos + 1 + stride]); pos += 1 + stride
        if f == 1:
            for x in range(ch, stride): line[x] = (line[x] + line[x - ch]) & 255
        elif f == 2:
            for x in range(stride): line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride): line[x] = (line[x] + ((line[x - ch] if x >= ch else 0) + prev[x]) // 2) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - ch] if x >= ch else 0; b = prev[x]; c = prev[x - ch] if x >= ch else 0
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        row = []
        for x in range(w):
            px = line[x * ch:(x + 1) * ch]
            if ctype == 6: row.append(tuple(px))
            elif ctype == 2: row.append((px[0], px[1], px[2], 255))
            elif ctype == 0: row.append((px[0], px[0], px[0], 255))
            elif ctype == 4: row.append((px[0], px[0], px[0], px[1]))
            else:
                k = px[0]; a = trns[k] if trns and k < len(trns) else 255
                row.append((plte[k * 3], plte[k * 3 + 1], plte[k * 3 + 2], a))
        out.append(row)
        prev = line
    return w, h, out


def write_png(path, w, h, rows):
    raw = bytearray()
    for r in rows:
        raw += b"\x00" + b"".join(bytes(c) for c in r)
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))
    pack(path)


def pack(path):
    """Re-saves a PNG smaller with ffmpeg's per-row filters (often 10-30%), when ffmpeg is there.
    Lossless: kept only if every pixel decodes the same and the file got smaller."""
    if not shutil.which("ffmpeg"):
        return
    tmp = path + ".pack.png"
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-pred", "mixed", "-compression_level", "100", tmp],
                       check=True, capture_output=True, timeout=120)
        rgba = lambda p: subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
                                        check=True, capture_output=True, timeout=120).stdout
        if os.path.getsize(tmp) < os.path.getsize(path) and rgba(tmp) == rgba(path):
            os.replace(tmp, path)
    except Exception:
        pass
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def load(src, max_side=1600):
    tmp = tempfile.mktemp(suffix=".png")
    subprocess.run(["sips", "-s", "format", "png", "-Z", str(max_side), src, "--out", tmp], check=True, capture_output=True)
    try:
        return read_png(tmp)
    finally:
        os.remove(tmp)


def key(w, h, px, lines=True):
    """Alpha mask: background flood-filled from the border, plus near-exact matches anywhere."""
    border = [px[y][x] for x in range(w) for y in (0, h - 1)] + [px[y][x] for y in range(h) for x in (0, w - 1)]
    border = [c for c in border if c[3] > 0]
    if not border:  # already transparent
        return [[c[3] > 127 for c in row] for row in px]
    # The background is the commonest colour of the whole sheet (a drawn frame can hide it on the border).
    border = [px[y][x] for y in range(0, h, 5) for x in range(0, w, 5) if px[y][x][3] > 0]
    counts = {}
    for c in border:
        k = (c[0] // 8, c[1] // 8, c[2] // 8)
        counts[k] = counts.get(k, 0) + 1
    k = max(counts, key=counts.get)
    sel = [c for c in border if (c[0] // 8, c[1] // 8, c[2] // 8) == k]
    bg = tuple(sum(c[i] for c in sel) // len(sel) for i in range(3))
    d2 = lambda c: (c[0] - bg[0]) ** 2 + (c[1] - bg[1]) ** 2 + (c[2] - bg[2]) ** 2
    near = lambda c: c[3] < 128 or d2(c) < 110 ** 2
    fg = [[True] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near(px[y][x]) and fg[y][x]: fg[y][x] = False; q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if near(px[y][x]) and fg[y][x]: fg[y][x] = False; q.append((x, y))
    # Cells closed in by grid lines: seed from every pixel that is the background colour itself.
    for y in range(h):
        for x in range(w):
            if fg[y][x] and px[y][x][3] >= 128 and d2(px[y][x]) < 40 ** 2: fg[y][x] = False; q.append((x, y))
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and fg[ny][nx] and near(px[ny][nx]):
                fg[ny][nx] = False; q.append((nx, ny))
    for y in range(h):
        for x in range(w):
            if fg[y][x] and (px[y][x][3] < 128 or d2(px[y][x]) < 55 ** 2):
                fg[y][x] = False
    # Drawn grid lines: rows/columns that are mostly foreground across the whole sheet.
    def longest(v):
        best = run = 0
        for on in v:
            run = run + 1 if on else 0
            best = max(best, run)
        return best
    for y in range(h if lines else 0):
        if longest(fg[y]) > 0.6 * w:
            fg[y] = [False] * w
    for x in range(w if lines else 0):
        if longest(fg[y][x] for y in range(h)) > 0.6 * h:
            for y in range(h): fg[y][x] = False
    # A soft halo of the background colour (magenta, blue...) on the edge pixels.
    green = bg[1] > bg[0] + 60 and bg[1] > bg[2] + 60
    if not green:
        drop = [(x, y) for y in range(h) for x in range(w) if fg[y][x] and d2(px[y][x]) < 150 ** 2
                and any(0 <= x + dx < w and 0 <= y + dy < h and not fg[y + dy][x + dx] for dx in (-1, 0, 1) for dy in (-1, 0, 1))]
        for x, y in drop: fg[y][x] = False
    # Green spill on edge pixels.
    if green:
        for y in range(h):
            for x in range(w):
                if not fg[y][x]: continue
                edge = any(0 <= x + dx < w and 0 <= y + dy < h and not fg[y + dy][x + dx] for dx in (-1, 0, 1) for dy in (-1, 0, 1))
                r, g, b, a = px[y][x]
                if edge and g > max(r, b):
                    px[y][x] = (r, max(r, b), b, a)
    return fg


def bands(occ, n, length):
    """Split 0..length into n bands at the widest empty gaps of `occ`; equal split if that fails."""
    runs, start = [], None
    for i, v in enumerate(occ + [0]):
        if v and start is None: start = i
        if not v and start is not None: runs.append((start, i)); start = None
    if len(runs) >= n:
        gaps = sorted(((runs[i + 1][0] - runs[i][1], i) for i in range(len(runs) - 1)), reverse=True)[: n - 1]
        cuts = sorted((runs[i][1] + runs[i + 1][0]) // 2 for _, i in gaps)
        edges = [0] + cuts + [length]
        sizes = [edges[i + 1] - edges[i] for i in range(n)]
        if min(sizes) > length / n * 0.45:
            return [(edges[i], edges[i + 1]) for i in range(n)]
    return [(round(length * i / n), round(length * (i + 1) / n)) for i in range(n)]


def frames(w, h, px, fg, cols, rows):
    occ_y = [sum(1 for x in range(w) if fg[y][x]) > 1 for y in range(h)]
    out = []
    for (y0, y1) in bands(occ_y, rows, h):
        occ_x = [any(fg[y][x] for y in range(y0, y1)) for x in range(w)]
        row = []
        for (x0, x1) in bands(occ_x, cols, w):
            pts = [(x, y) for y in range(y0, y1) for x in range(x0, x1) if fg[y][x]]
            if not pts:
                row.append(None); continue
            bx0, bx1 = min(p[0] for p in pts), max(p[0] for p in pts) + 1
            by0, by1 = min(p[1] for p in pts), max(p[1] for p in pts) + 1
            # Centre on the feet: the opaque columns of the lowest 30%.
            low = [p[0] for p in pts if p[1] >= by1 - (by1 - by0) * 0.3]
            cx = sum(low) / len(low)
            row.append(dict(box=(bx0, by0, bx1, by1), cx=cx))
        out.append(row)
    return out


def grid_lines(w, h, px, x0, y0, x1, y1, cols, rows):
    """Cell edges: drawn dark grid lines near the equal-grid edges when the sheet has them."""
    # Grid lines are dark, but not always near black: Kael's are a dark green (0,122,0). A lighter
    # threshold is only tried when the dark one doesn't find every line (it would miss Bram's).
    def edges_any(n, a, b, count_of):
        for thr in (90, 135):
            got = edges(n, a, b, count_of(lambda c, t=thr: max(c[:3]) < t), exact=True)
            if got:
                return got
        return edges(n, a, b, count_of(lambda c: max(c[:3]) < 90))
    def edges(n, a, b, count, exact=False):
        cell = (b - a) / n
        found = [v for v in range(a, b) if count(v)]
        # The drawn lines themselves (runs of found rows), when there are exactly the n-1 inner ones:
        # generated sheets are not always an equal grid (Pip's rows are 298-350 px).
        runs = []
        for v in found:
            if runs and v - runs[-1][-1] <= 2:
                runs[-1].append(v)
            else:
                runs.append([v])
        lines = [round(sum(r) / len(r)) for r in runs if cell * 0.4 < sum(r) / len(r) - a < (b - a) - cell * 0.4]
        if len(lines) == n - 1 and all(cell * 0.6 < y - x < cell * 1.4 for x, y in zip([a] + lines, lines + [b])):
            return [a] + lines + [b]
        if exact:
            return None
        out = [a]
        for i in range(1, n):
            e = a + cell * i
            near = [v for v in found if abs(v - e) < cell * 0.15]
            out.append(round(sum(near) / len(near)) if near else round(e))
        return out + [b]
    ys = edges_any(rows, y0, y1, lambda dark: lambda y: sum(dark(px[y][x]) for x in range(x0, x1, 2)) > 0.6 * (x1 - x0) / 2)
    xs = edges_any(cols, x0, x1, lambda dark: lambda x: sum(dark(px[y][x]) for y in range(y0, y1, 2)) > 0.6 * (y1 - y0) / 2)
    return xs, ys


def frames_grid(w, h, px, fg, cols, rows, x0=0, y0=0, x1=None, y1=None):
    """Grid inside (x0,y0)-(x1,y1): each frame keeps its place in its cell; feet on the row's median bottom."""
    x1, y1 = x1 or w, y1 or h
    xs, ys = grid_lines(w, h, px, x0, y0, x1, y1, cols, rows)
    out = []
    for r in range(rows):
        cy0, cy1 = ys[r] + 2, ys[r + 1] - 2
        row = []
        for c in range(cols):
            cx0, cx1 = xs[c] + 2, xs[c + 1] - 2
            # Inside an oval over the cell (round VFX, no square edges), then drop the
            # pieces that are not the figure and touch the cell's border (a neighbour's hair).
            ccx, ccy, rx, ry = (cx0 + cx1) / 2, (cy0 + cy1) / 2, (cx1 - cx0) * 0.53, (cy1 - cy0) * 0.53
            inside = {(x, y) for y in range(cy0, cy1) for x in range(cx0, cx1)
                      if fg[y][x] and ((x - ccx) / rx) ** 2 + ((y - ccy) / ry) ** 2 <= 1}
            comps, seen = [], set()
            for p in inside:
                if p in seen: continue
                comp, q = [], [p]
                seen.add(p)
                while q:
                    x, y = q.pop(); comp.append((x, y))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            n = (x + dx, y + dy)
                            if n in inside and n not in seen: seen.add(n); q.append(n)
                comps.append(comp)
            comps.sort(key=len, reverse=True)
            keep = set(comps[0]) if comps else set()
            for comp in comps[1:]:
                edge = any(x <= cx0 + 1 or x >= cx1 - 2 or y <= cy0 + 1 or y >= cy1 - 2 for x, y in comp)
                xs_, ys_ = [p[0] for p in comp], [p[1] for p in comp]
                cw, ch = max(xs_) - min(xs_) + 1, max(ys_) - min(ys_) + 1
                line = (ch <= 4 and cw >= 6 * ch) or (cw <= 4 and ch >= 6 * cw)  # a piece of a grid line
                if not edge and not line and len(comp) >= 4: keep.update(comp)
            pts = list(keep)
            if len(pts) < 30:
                row.append(None); continue
            box = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts) + 1, max(p[1] for p in pts) + 1)
            # Feet: the lowest row that still has a solid run of pixels (skips stray VFX below).
            counts = {}
            for x, y in pts: counts[y] = counts.get(y, 0) + 1
            feet = max((y for y, n in counts.items() if n >= (cx1 - cx0) * 0.06), default=box[3] - 1) + 1
            row.append(dict(box=box, cx=(cx0 + cx1) / 2, clip=(cx0, cy0, cx1, cy1), feet=feet, keep=keep))
        bottoms = sorted(f["feet"] for f in row if f)
        med = bottoms[len(bottoms) // 2] if bottoms else 0
        for f in row:
            if f: f["base"] = med if abs(f["feet"] - med) < (cy1 - cy0) * 0.08 else f["feet"]
        out.append(row)
    return out


def render(px, fg, f, s, cell, base):
    """One cell: the frame scaled by s, feet at y=base, feet centre at x=cell/2."""
    img = [[(0, 0, 0, 0)] * cell for _ in range(cell)]
    if not f: return img
    bx0, by0, bx1, by1 = f.get("clip") or f["box"]
    anchor = f.get("base", f["box"][3])
    keep = f.get("keep")
    on = (lambda x, y: (x, y) in keep) if keep is not None else (lambda x, y: fg[y][x])
    for oy in range(cell):
        for ox in range(cell):
            sx0 = f["cx"] + (ox - cell / 2) / s
            sy0 = anchor + (oy - base) / s
            sx1, sy1 = sx0 + 1 / s, sy0 + 1 / s
            ix0, iy0, ix1, iy1 = max(bx0, int(sx0)), max(by0, int(sy0)), min(bx1, int(sx1 + 0.999)), min(by1, int(sy1 + 0.999))
            if ix1 <= ix0 or iy1 <= iy0: continue
            r = g = b = n = tot = 0
            for yy in range(iy0, iy1):
                for xx in range(ix0, ix1):
                    tot += 1
                    if on(xx, yy):
                        c = px[yy][xx]; r += c[0]; g += c[1]; b += c[2]; n += 1
            if n * 2 >= tot:
                img[oy][ox] = (r // n, g // n, b // n, 255)
    return img


def main():
    a = sys.argv[1:]
    opt = lambda name, d: type(d)(a[a.index(name) + 1]) if name in a else d
    src, out, cols, rows = a[0], a[1], int(a[2]), int(a[3])
    cell, height, ref = opt("--cell", 128), opt("--height", 108.0), opt("--ref", "")
    w, h, px = load(src)
    fg = key(w, h, px)
    if "--grid" in a:
        crop = [float(v) for v in opt("--crop", "0,0,1,1").split(",")]
        fr = frames_grid(w, h, px, fg, cols, rows, round(crop[0] * w), round(crop[1] * h), round(crop[2] * w), round(crop[3] * h))
    else:
        fr = frames(w, h, px, fg, cols, rows)
    hs = sorted(f.get("base", f["box"][3]) - f["box"][1] for f in (fr[0] if not ref else sum(fr, [])) if f)
    s = height / hs[len(hs) // 2]
    base = cell - cell // 20
    pattern = [int(v) for v in opt("--pattern", ",".join(str(i) for i in range(cols))).split(",")]
    fr = [[row[i] for i in pattern] for row in fr]
    cols = len(pattern)
    atlas = [[(0, 0, 0, 0)] * (cell * cols) for _ in range(cell * rows)]
    for r in range(rows):
        for c in range(cols):
            img = render(px, fg, fr[r][c] if c < len(fr[r]) else None, s, cell, base)
            for y in range(cell):
                atlas[r * cell + y][c * cell:(c + 1) * cell] = img[y]
    write_png(out, cell * cols, cell * rows, atlas)
    if "--mirror" in a:
        m = [[(0, 0, 0, 0)] * (cell * cols) for _ in range(cell * rows)]
        for r in range(rows):
            for c in range(cols):
                for y in range(cell):
                    m[r * cell + y][c * cell:(c + 1) * cell] = list(reversed(atlas[r * cell + y][c * cell:(c + 1) * cell]))
        write_png(a[a.index("--mirror") + 1], cell * cols, cell * rows, m)
    print(f"{os.path.basename(out)}: {cols}x{rows} frames, scale {s:.3f}, missing {sum(1 for row in fr for f in row if not f)}")


if __name__ == "__main__":
    main()
