"""Herdventure island (3/4 view), its foreground layer, the Slime King, and the walk graph."""
import json, math, os, random, sys
from pix import Pix, rgb, shade, mix

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
VER = sys.argv[2] if len(sys.argv) > 2 else "1"
W, H = 320, 210
rnd = random.Random(5)
C = rgb

bg = Pix(W, H)
fg = Pix(W, H)

# ---------------- ocean ----------------
for y in range(H):
    for x in range(W):
        bg.p[y][x] = mix(C("#2f6fcf"), C("#2256a8"), min(1, y / H * 0.9))
for _ in range(260):
    x, y = rnd.randrange(W - 4), rnd.randrange(H)
    bg.rect(x, y, rnd.choice([2, 3, 4]), 1, C("#5a9be8"))

# ---------------- island ----------------
CX, CY, RX, RY = 160, 100, 150, 86


def inside(x, y):
    a = math.atan2(y - CY, x - CX)
    r = 1 + 0.06 * math.sin(a * 3 + 1) + 0.04 * math.sin(a * 7) + 0.03 * math.sin(a * 13 + 2)
    return ((x + 0.5 - CX) / RX) ** 2 + ((y + 0.5 - CY) / RY) ** 2 <= r * r


# Cliff below the south edge (the island's thickness), then the shore foam.
for x in range(W):
    edge = None
    for y in range(H - 1, -1, -1):
        if inside(x, y):
            edge = y
            break
    if edge is None:
        continue
    depth = 7 + int(2 * math.sin(x * 0.2))
    for d in range(1, depth + 1):
        yy = edge + d
        if yy >= H or inside(x, yy):
            continue
        c = C("#6a4a30") if d <= 2 else C("#5a5d68") if (x + d) % 5 else C("#4a4d58")
        bg.set(x, yy, shade(c, 1 - d * 0.03))
    if edge + depth + 1 < H:
        bg.set(x, edge + depth + 1, C("#cfe8ff"))
for y in range(H):
    for x in range(W):
        if not inside(x, y) and any(inside(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, -1))) and bg.p[y][x][2] > 150:
            bg.p[y][x] = C("#d8eeff")

GRASS = [C("#5fa84c"), C("#56a045"), C("#64b052")]
for y in range(H):
    for x in range(W):
        if inside(x, y):
            near_edge = not all(inside(x + dx, y + dy) for dx in (-3, 0, 3) for dy in (-3, 0, 3))
            bg.p[y][x] = C("#e6d39a") if near_edge else GRASS[(x * 7 + y * 13 + rnd.randrange(3)) % 3]
for _ in range(500):
    x, y = rnd.randrange(W), rnd.randrange(H)
    if inside(x, y) and bg.p[y][x] in GRASS:
        bg.set(x, y, C("#78c262")); bg.set(x + 1, y - 1, C("#78c262"))


# ---------------- paths ----------------
def path(points, wdt=5):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        n = int(max(abs(x1 - x0), abs(y1 - y0)))
        for i in range(n + 1):
            t = i / max(1, n)
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            for dx in range(-wdt // 2, wdt // 2 + 1):
                for dy in range(-wdt // 2, wdt // 2 + 1):
                    if dx * dx + dy * dy <= (wdt / 2) ** 2 + 0.5 and inside(int(x + dx), int(y + dy)):
                        c = C("#c9a96e") if (int(x + dx) + int(y + dy)) % 7 else C("#b8955a")
                        bg.set(x + dx, y + dy, c)


PLAZA = (160, 112)
DOORS = {"guild": (160, 66), "tavern": (62, 86), "forge": (258, 82), "tower": (212, 74), "arena": (214, 140),
         "fire": (100, 150), "pond": (58, 140), "dock": (160, 184), "board": (192, 100)}
for d in DOORS.values():
    path([PLAZA, ((PLAZA[0] + d[0]) / 2, (PLAZA[1] + d[1]) / 2 + 4), d])

# Plaza: cobbles in a circle.
for y in range(PLAZA[1] - 20, PLAZA[1] + 21):
    for x in range(PLAZA[0] - 32, PLAZA[0] + 33):
        if ((x - PLAZA[0]) / 32) ** 2 + ((y - PLAZA[1]) / 20) ** 2 <= 1:
            c = C("#b8b4ac") if ((x // 4) + (y // 3)) % 2 else C("#a8a49c")
            if x % 4 == 0 or y % 3 == 0:
                c = shade(c, 0.85)
            bg.set(x, y, c)


# ---------------- props ----------------
def shadow(p, cx, cy, rx, ry):
    p.ellipse(cx, cy, rx, ry, (20, 30, 20, 90))


def building(x, y, w, wall_h, roof_h, wall, roof, door=True, windows=2, sign=None):
    """Top-left (x, y) of the roof; the front wall hangs below it."""
    shadow(bg, x + w / 2, y + roof_h + wall_h, w / 2 + 3, 4)
    # Wall with planks.
    for yy in range(y + roof_h, y + roof_h + wall_h):
        for xx in range(x + 2, x + w - 2):
            c = C(wall) if (yy - y) % 4 else shade(C(wall), 0.88)
            if xx > x + w - 8:
                c = shade(c, 0.86)
            bg.set(xx, yy, c)
    bg.rect(x + 2, y + roof_h + wall_h - 2, w - 4, 2, shade(C(wall), 0.7))
    # Roof: rows of shingles, eaves overhang.
    for i in range(roof_h):
        inset = max(0, (roof_h - i) // 3 - 1)
        for xx in range(x + inset, x + w - inset):
            c = C(roof) if (i % 3) else shade(C(roof), 0.8)
            if (xx + i) % 6 == 0 and i % 3:
                c = shade(C(roof), 0.9)
            if xx > x + w - inset - 6:
                c = shade(c, 0.85)
            bg.set(xx, y + i, c)
    bg.rect(x, y + roof_h - 1, w, 1, shade(C(roof), 0.6))
    for xx in range(x + 2, x + w - 2):
        bg.set(xx, y + 1, mix(C(roof), C("#ffffff"), 0.25))
    mid = x + w // 2
    if door:
        bg.rect(mid - 3, y + roof_h + wall_h - 10, 7, 10, C("#5a3a24"))
        bg.rect(mid - 2, y + roof_h + wall_h - 9, 5, 9, C("#7a5234"))
        bg.set(mid + 1, y + roof_h + wall_h - 5, C("#e8b64a"))
    for k in range(windows):
        wx = x + 6 + k * (w - 18) // max(1, windows - 1) if windows > 1 else x + 6
        if abs(wx + 2 - mid) < 7:
            continue
        bg.rect(wx, y + roof_h + 3, 6, 5, C("#4a3020"))
        bg.rect(wx + 1, y + roof_h + 4, 4, 3, C("#ffd86b"))
        bg.set(wx + 1, y + roof_h + 4, C("#fff3c0"))


def tree(cx, cy, r=8, kind="oak"):
    shadow(bg, cx + 2, cy + 1, r * 0.9, 3)
    bg.rect(cx - 1, cy - 6, 3, 7, C("#6a4528")); bg.set(cx + 1, cy - 6, C("#4a3020"))
    leaf = [C("#2f7a3a"), C("#3e8f45"), C("#56a852"), C("#78c262")] if kind == "oak" else [C("#c0567a"), C("#e07aa0"), C("#f29ac7"), C("#ffd0e4")]
    top = cy - 6 - r
    for (dx, dy, rr) in ((0, 0, r), (-r * 0.55, r * 0.25, r * 0.7), (r * 0.55, r * 0.25, r * 0.7), (0, -r * 0.4, r * 0.7)):
        fg.ellipse(cx + dx, top + r * 0.6 + dy, rr, rr * 0.85, leaf[0])
    for (dx, dy, rr) in ((0, -1, r * 0.8), (-r * 0.5, 0, r * 0.5), (r * 0.4, -r * 0.3, r * 0.5)):
        fg.ellipse(cx + dx - 1, top + r * 0.5 + dy, rr, rr * 0.8, leaf[1])
    fg.ellipse(cx - r * 0.3, top + r * 0.25, r * 0.45, r * 0.35, leaf[2])
    for _ in range(int(r)):
        fg.set(cx - r * 0.5 + rnd.random() * r * 0.7, top + rnd.random() * r * 0.8, leaf[3])


def lantern(x, y):
    bg.rect(x, y - 9, 1, 9, C("#3a2a2a"))
    bg.rect(x - 1, y - 12, 3, 3, C("#ffcf6b")); bg.set(x, y - 11, C("#fff3c0"))


# Guild Hall (north, the biggest), Tavern (west), Forge (east), Mage tower.
building(128, 22, 64, 24, 20, "#d8c59b", "#3a63b8", windows=3)
bg.rect(156, 16, 8, 8, C("#e8b64a")); bg.rect(158, 18, 4, 4, C("#3a63b8"))  # crest
for bx in (134, 184):
    bg.rect(bx, 44, 3, 12, C("#c8323a")); bg.set(bx + 1, 56, C("#e8b64a"))
building(36, 50, 52, 20, 16, "#c9a06a", "#a0432f", windows=2)
bg.rect(86, 64, 1, 8, C("#4a3020")); bg.rect(80, 66, 7, 5, C("#8a5a2b")); bg.set(83, 68, C("#ffd23f"))  # sign: mug
building(234, 46, 48, 20, 16, "#8a8f99", "#5a5d68", windows=1)
bg.rect(270, 30, 7, 16, C("#6f7480")); bg.rect(270, 30, 7, 2, C("#4a4d58"))  # chimney
bg.rect(274, 86, 10, 3, C("#6f7884")); bg.rect(276, 89, 6, 3, C("#5a6270")); bg.rect(272, 85, 14, 1, C("#9aa4b1"))  # anvil
# Mage tower: a round stone tower with a purple cone.
shadow(bg, 212, 74, 12, 3)
for yy in range(30, 74):
    for xx in range(202, 223):
        c = C("#b4aec4") if (yy // 4 + xx // 5) % 2 else C("#a49eb6")
        if xx > 217:
            c = shade(c, 0.85)
        bg.set(xx, yy, c)
for i in range(20):
    w = 1 + i * 0.75
    for xx in range(int(212 - w), int(212 + w) + 1):
        bg.set(xx, 12 + i, C("#6a3fa0") if xx < 212 + w * 0.4 else C("#4a2a7a"))
bg.rect(209, 66, 6, 8, C("#4a3a5a")); bg.rect(210, 40, 4, 5, C("#7fd4ff")); bg.set(210, 40, C("#e9fbff"))

# Fountain in the plaza.
shadow(bg, 160, 118, 13, 3)
bg.ellipse(160, 113, 12, 6, C("#8a8f99")); bg.ellipse(160, 112, 10, 4.5, C("#4a90e2")); bg.ellipse(158, 111, 4, 1.6, C("#a8d4ff"))
bg.rect(158, 102, 5, 10, C("#9aa0aa")); bg.ellipse(160, 101, 4, 2, C("#8a8f99")); bg.set(160, 97, C("#a8d4ff"))

# Arena (south east): a stone ring with pillars and banners; the boss stands at its back.
AR = (250, 134)
for y in range(AR[1] - 23, AR[1] + 24):
    for x in range(AR[0] - 44, AR[0] + 45):
        d = ((x - AR[0]) / 40) ** 2 + ((y - AR[1]) / 21) ** 2
        if d <= 1 and inside(x, y):
            c = C("#9a958c") if ((x // 5) + (y // 4)) % 2 else C("#8c877e")
            if d > 0.82:
                c = C("#6f6a62")
            bg.set(x, y, c)
for a in range(200, 341, 28):
    px, py = int(AR[0] + math.cos(math.radians(a)) * 38), int(AR[1] + math.sin(math.radians(a)) * 19)
    bg.rect(px - 2, py - 14, 5, 14, C("#b4b0a8")); bg.rect(px + 1, py - 14, 2, 14, C("#94908a"))
    bg.rect(px - 3, py - 16, 7, 2, C("#d8d4cc"))
    bg.rect(px - 1, py - 19, 3, 3, C("#ff9a3d")); bg.set(px, py - 20, C("#ffd86b"))
for px in (212, 286):
    bg.rect(px, 128, 2, 12, C("#5a3a24")); bg.rect(px + 2, 128, 6, 7, C("#c8323a")); bg.set(px + 4, 130, C("#ffd23f"))

# Quest board.
B = DOORS["board"]
shadow(bg, B[0], B[1] - 1, 9, 2)
bg.rect(B[0] - 8, B[1] - 16, 2, 16, C("#5a3a24")); bg.rect(B[0] + 7, B[1] - 16, 2, 16, C("#5a3a24"))
bg.rect(B[0] - 9, B[1] - 18, 19, 11, C("#8a5a2b")); bg.rect(B[0] - 8, B[1] - 17, 17, 9, C("#a8743e"))
for (px, py, c) in ((-6, -15, "#f4ecd8"), (-1, -16, "#ffe9a8"), (4, -15, "#f4ecd8"), (-3, -11, "#f4ecd8"), (3, -11, "#ffd0d0")):
    bg.rect(B[0] + px, B[1] + py, 4, 3, C(c))
bg.set(B[0] + 5, B[1] - 15, C("#c0392b"))

# Campfire with log seats.
F = DOORS["fire"]
for a in range(0, 360, 40):
    bg.set(F[0] + round(math.cos(math.radians(a)) * 5), F[1] + round(math.sin(math.radians(a)) * 3), C("#8a8f99"))
bg.rect(F[0] - 3, F[1] - 1, 7, 2, C("#6a4528")); bg.rect(F[0] - 1, F[1] - 2, 3, 1, C("#4a3020"))
for (lx, ly) in ((F[0] - 16, F[1] - 2), (F[0] + 10, F[1] - 2), (F[0] - 4, F[1] + 9)):
    bg.rect(lx, ly, 8, 3, C("#7a5234")); bg.rect(lx, ly, 8, 1, C("#9a6a44"))

# Pond with lily pads.
P = (40, 146)
bg.ellipse(P[0], P[1], 20, 10, C("#d8c890"))
bg.ellipse(P[0], P[1], 18, 8.5, C("#3b82c4")); bg.ellipse(P[0] - 4, P[1] - 2, 8, 3, C("#5a9be8"))
for (lx, ly) in ((-8, 2), (6, -2), (10, 4)):
    bg.ellipse(P[0] + lx, P[1] + ly, 2.2, 1.4, C("#3e8f45")); bg.set(P[0] + lx, P[1] + ly - 1, C("#ff9ac8"))

# Dock to the south.
for yy in range(176, 204):
    for xx in range(154, 167):
        if not inside(xx, yy) or yy > 182:
            bg.set(xx, yy, C("#9a6a44") if yy % 3 else C("#7a5234"))
for px in (154, 166):
    bg.rect(px, 186, 1, 18, C("#5a3a24"))

# Market stalls south of the plaza.
for (sx, sy, awn) in ((118, 150, "#e0604f"), (196, 152, "#4f8fd6")):
    shadow(bg, sx + 8, sy + 10, 10, 2)
    bg.rect(sx, sy + 3, 16, 7, C("#8a5a2b")); bg.rect(sx + 1, sy + 3, 14, 2, C("#f4d58a"))
    for i in range(16):
        bg.rect(sx + i, sy - 2, 1, 5, C(awn) if (i // 2) % 2 else C("#fff6de"))
    bg.set(sx + 4, sy + 4, C("#e0604f")); bg.set(sx + 7, sy + 4, C("#8fcf6a")); bg.set(sx + 10, sy + 4, C("#ffd23f"))

# Trees (canopies in the foreground layer), flowers and lanterns.
for (tx, ty, r, k) in ((22, 78, 9, "oak"), (16, 112, 8, "oak"), (100, 36, 9, "sakura"), (114, 60, 7, "oak"), (232, 30, 7, "oak"),
                       (296, 92, 9, "oak"), (300, 128, 8, "sakura"), (80, 176, 8, "sakura"), (124, 186, 7, "oak"),
                       (198, 186, 8, "oak"), (52, 30 + 18, 6, "oak"), (288, 60, 6, "sakura")):
    if inside(tx, ty):
        tree(tx, ty, r, k)
for _ in range(80):
    x, y = rnd.randrange(W), rnd.randrange(H)
    if inside(x, y) and bg.p[y][x] in GRASS and all(inside(x + d, y + d) for d in (-4, 4)):
        bg.set(x, y, rnd.choice([C("#ffd86b"), C("#ff9ac8"), C("#ffffff"), C("#9fd3ff")]))
for (lx, ly) in ((140, 92), (180, 92), (140, 134), (180, 134), (110, 112), (210, 112)):
    lantern(lx, ly)

bg.png(os.path.join(OUT, f"island-{VER}.png"), scale=4)
fg.png(os.path.join(OUT, f"island-fg-{VER}.png"), scale=4)

# ---------------- the Slime King ----------------
BW, BH = 64, 60


def slime(f, row):
    p = Pix(BW, BH)
    base, dark, light = C("#7b4fd6"), C("#4e2f9a"), C("#b28cff")
    if row == "hurt" and f == 1:
        base, dark, light = C("#ffffff"), C("#d8d0ff"), C("#ffffff")
    sq = [0, 1, 2, 1][f] if row == "idle" else [0, -3, 5, 2][f] if row == "attack" else [0, 2, 0, 2][f]
    rx, ry = 26 + sq, 20 - sq * 0.8
    cx, cy = 32, 58 - ry
    p.ellipse(cx, 57, rx + 2, 3, (20, 10, 40, 110))
    p.ellipse(cx, cy, rx, ry, dark)
    p.ellipse(cx - 1, cy - 1.5, rx - 2, ry - 2.5, base)
    p.ellipse(cx - rx * 0.4, cy - ry * 0.45, rx * 0.28, ry * 0.2, light)
    p.set(int(cx - rx * 0.5), int(cy - ry * 0.55), C("#ffffff"))
    for dx in (-14, 6, 18):
        p.ellipse(cx + dx, 56, 2, 2.5, dark)
    ey = cy - ry * 0.12
    for ex in (cx - 9, cx + 9):
        p.ellipse(ex, ey, 4, 4.5 if row != "attack" or f != 2 else 3, C("#ffffff"))
        p.ellipse(ex + (1 if ex > cx else -1) * 0.5, ey + 0.8, 2, 2.6, C("#24172e"))
        p.set(int(ex - 1), int(ey - 1), C("#ffffff"))
    p.line(cx - 14, ey - 6, cx - 5, ey - 4, C("#24172e")); p.line(cx + 14, ey - 6, cx + 5, ey - 4, C("#24172e"))
    if row == "attack" and f in (1, 2):
        p.ellipse(cx, ey + 9, 7, 4, C("#2a0d2e")); p.rect(cx - 5, ey + 6, 3, 2, C("#ffffff")); p.rect(cx + 2, ey + 6, 3, 2, C("#ffffff"))
    else:
        p.line(cx - 5, ey + 8, cx + 5, ey + 8, C("#2a0d2e")); p.set(cx - 3, ey + 9, C("#ffffff")); p.set(cx + 3, ey + 9, C("#ffffff"))
    # Crown.
    ty = int(cy - ry) - 1
    p.rect(cx - 9, ty - 4, 19, 5, C("#e8b64a")); p.rect(cx - 9, ty, 19, 1, C("#b8862a"))
    for k in (-9, -3, 3, 9):
        p.rect(cx + k - 1, ty - 8, 3, 4, C("#e8b64a")); p.set(cx + k, ty - 9, C("#fff3a8"))
    p.set(cx, ty - 2, C("#ff3b5c")); p.set(cx - 6, ty - 2, C("#57c7ff")); p.set(cx + 6, ty - 2, C("#7be07b"))
    p.outline(darken=0.3)
    return p


atlas = Pix(BW * 4, BH * 3)
for r, row in enumerate(("idle", "attack", "hurt")):
    for f in range(4):
        atlas.blit(slime(f, row), f * BW, r * BH)
atlas.png(os.path.join(OUT, f"slime-king-{VER}.png"), scale=4)

# ---------------- the walk graph and places ----------------
nodes = {
    "plaza_n": (160, 92), "plaza_s": (160, 134), "plaza_w": (130, 113), "plaza_e": (190, 113),
    "guild": (160, 70), "tavern": (62, 90), "tavern_y": (90, 100), "forge": (258, 88), "forge_y": (232, 96),
    "tower": (212, 80), "board": (192, 104), "arena_gate": (214, 140), "arena": (238, 146),
    "fire": (100, 156), "fire_n": (112, 140), "pond": (64, 142), "dock": (160, 182), "south": (160, 160),
    "market_w": (126, 164), "market_e": (204, 166),
}
edges = [("plaza_n", "plaza_w"), ("plaza_n", "plaza_e"), ("plaza_s", "plaza_w"), ("plaza_s", "plaza_e"),
         ("plaza_n", "guild"), ("plaza_w", "tavern_y"), ("tavern_y", "tavern"), ("plaza_e", "board"), ("board", "tower"),
         ("plaza_e", "forge_y"), ("forge_y", "forge"), ("plaza_e", "arena_gate"), ("plaza_s", "arena_gate"), ("arena_gate", "arena"),
         ("plaza_w", "fire_n"), ("fire_n", "fire"), ("fire_n", "pond"), ("tavern_y", "pond"), ("plaza_s", "south"),
         ("south", "dock"), ("south", "market_w"), ("south", "market_e"), ("market_w", "fire"), ("market_e", "arena_gate")]
meta = {
    "ver": VER, "w": W, "h": H, "scale": 4,
    "nodes": nodes, "edges": edges,
    "boss": {"x": 254, "y": 130, "w": BW, "h": BH},
    "fight": [(226, 140), (238, 149), (254, 152), (270, 149), (282, 140), (224, 128), (284, 128), (246, 155)],
    "fire": F, "board": DOORS["board"], "pond": P,
    "labels": {"Guild Hall": (160, 18), "Tavern": (62, 46), "Forge": (258, 42), "Menara Mage": (212, 8),
               "Arena": (250, 106), "Quest": (192, 80), "Api Unggun": (100, 168), "Dermaga": (160, 200)},
    "wander": ["plaza_n", "plaza_s", "plaza_w", "plaza_e", "tavern", "pond", "dock", "market_w", "market_e", "fire_n", "guild", "tower"],
    "smoke": (273, 26), "torches": [],
}
open(os.path.join(OUT, "world.js"), "w").write(
    "// Written by world.py: the island's size (art px), walk graph, places and boss spot.\nexport default " + json.dumps(meta, indent=1) + ";\n")
print("world ok")

if os.environ.get("PREVIEW"):
    import copy
    pv = Pix(W, H)
    pv.blit(bg, 0, 0)
    pv.blit(slime(0, "idle"), meta["boss"]["x"] - BW // 2, meta["boss"]["y"] - BH)
    pv.blit(fg, 0, 0)
    for (x, y) in nodes.values():
        pv.set(x, y, C("#ff00ff"))
    pv.png(os.environ["PREVIEW"], scale=3)
