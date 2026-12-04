"""Original chibi heroes for Herdventure: 32x32 cells, 7 animations x 4 frames each."""
import math, os, sys
from pix import Pix, rgb, shade, mix

OUT = sys.argv[1]
VER = sys.argv[2] if len(sys.argv) > 2 else "1"
os.makedirs(OUT, exist_ok=True)
CELL = 32
CH = 38  # cell height: room for tall hats
ROWS = ["idle", "walk_r", "walk_l", "work", "happy", "blocked", "sleep"]

INK = rgb("#24172e")
WHITE = rgb("#ffffff")

HEROES = [
    dict(id="rin", name="Rin", cls="Swordmaster", skin="#ffd9b8", hair="#e0443e", hair_style="ponytail", eyes="#7a2a2a",
         main="#f4efe6", sec="#c8323a", acc="#e8b64a", legs="#2c2438", boots="#4a2f2a", tool="sword", head=None, fx="#ffd23f"),
    dict(id="kael", name="Kael", cls="Archmage", skin="#f5cfa8", hair="#3a5fcf", hair_style="spiky", eyes="#2a4aa0",
         main="#3b4fb8", sec="#24307a", acc="#ffd86b", legs="#24203a", boots="#3a2a4a", tool="staff", head="wizard", fx="#7fd4ff"),
    dict(id="momo", name="Momo", cls="Cleric", skin="#ffe0c8", hair="#ff9ac8", hair_style="long", eyes="#c0407a",
         main="#ffffff", sec="#f2b8d4", acc="#ffd23f", legs="#f4e6f0", boots="#c88aa8", tool="book", head="cat", fx="#fff3a8"),
    dict(id="bram", name="Bram", cls="Blacksmith", skin="#e8b48a", hair="#d9762b", hair_style="short", eyes="#3a2414",
         main="#7a5234", sec="#4a3020", acc="#b8c0cc", legs="#3a2a20", boots="#2a1d14", tool="hammer", head="horned", beard=True, fx="#ff9a3d"),
    dict(id="yuki", name="Yuki", cls="Ranger", skin="#ffe2cc", hair="#dfe6f2", hair_style="bob", eyes="#3a8a6a",
         main="#3f8a4a", sec="#26563a", acc="#c99a5a", legs="#3a3022", boots="#5a3e26", tool="bow", head="hood", fx="#a8f07a"),
    dict(id="zed", name="Zed", cls="Shadow", skin="#e9c4a0", hair="#2a2a3a", hair_style="spiky", eyes="#c0303a",
         main="#33304a", sec="#1f1c30", acc="#c0303a", legs="#22202e", boots="#15131f", tool="dagger", head="mask", fx="#d07aff"),
    dict(id="lumi", name="Lumi", cls="Alchemist", skin="#ffdcc4", hair="#8a5ad8", hair_style="bun", eyes="#6a3ab8",
         main="#5a3a8a", sec="#3a2560", acc="#7be07b", legs="#2a2240", boots="#3a2a50", tool="potion", head="witch", fx="#9cff8a"),
    dict(id="taro", name="Taro", cls="Paladin", skin="#f0c49c", hair="#f2d05a", hair_style="short", eyes="#2a4a8a",
         main="#c8d0dc", sec="#3a63b8", acc="#e8b64a", legs="#2a3050", boots="#4a4a5a", tool="shield", head="helmet", fx="#ffe58a"),
]


def C(h):
    return rgb(h)


def draw_tool(p, kind, hx, hy, ang, s, frame=0, glow=False):
    """A tool held at hand (hx,hy), pointing at angle ang (degrees, 0 = up, 90 = right)."""
    a = math.radians(ang)
    ux, uy = math.sin(a), -math.cos(a)
    steel, wood, gold = C("#e4eaf2"), C("#8a5a2b"), C(s["acc"])
    if kind == "sword":
        p.line(hx - ux * 2, hy - uy * 2, hx, hy, C("#5a3a2a"))
        p.line(hx + uy * 2, hy - ux * 2, hx - uy * 2, hy + ux * 2, gold)
        for i in range(1, 11):
            p.set(round(hx + ux * i), round(hy + uy * i), steel)
            p.set(round(hx + ux * i + uy * 0.8), round(hy + uy * i - ux * 0.8), C("#aab4c2"))
    elif kind == "staff":
        p.line(hx - ux * 4, hy - uy * 4, hx + ux * 9, hy + uy * 9, wood)
        ox, oy = hx + ux * 11, hy + uy * 11
        r = 2.2 + (0.8 if glow else 0)
        p.ellipse(ox, oy, r, r, C(s["fx"]))
        p.set(round(ox - 0.5), round(oy - 1), WHITE)
    elif kind == "hammer":
        p.line(hx - ux * 2, hy - uy * 2, hx + ux * 7, hy + uy * 7, wood)
        ex, ey = hx + ux * 8, hy + uy * 8
        for t in range(-3, 4):
            for w in range(-1, 2):
                p.set(round(ex + uy * t + ux * w), round(ey - ux * t + uy * w), C("#9aa4b1") if w < 1 else C("#6f7884"))
    elif kind == "bow":
        for t in range(-6, 7):
            bend = 2.5 * (1 - (t / 6) ** 2)
            p.set(round(hx + uy * t + ux * bend), round(hy - ux * t + uy * bend), wood)
        p.line(hx + uy * -6, hy - ux * -6, hx + uy * 6, hy - ux * 6, C("#f4ecd8"))
    elif kind == "book":
        p.rect(hx - 3, hy - 3, 7, 5, C(s["sec"]))
        p.rect(hx - 2, hy - 3, 2, 4, C("#fff8e8")); p.rect(hx + 1, hy - 3, 2, 4, C("#fff8e8"))
        if glow:
            p.set(hx, hy - 5, C(s["fx"])); p.set(hx - 2, hy - 6, C(s["fx"])); p.set(hx + 2, hy - 7, C(s["fx"]))
    elif kind == "dagger":
        p.line(hx, hy, hx + ux * 6, hy + uy * 6, steel)
        p.set(round(hx - ux), round(hy - uy), C("#3a2a3a"))
    elif kind == "potion":
        p.rect(hx - 1, hy - 5, 3, 2, C("#c8d0dc"))
        p.ellipse(hx + 0.5, hy - 0.5, 3, 3, C(s["fx"]))
        p.set(hx - 1, hy - 2, WHITE)
        if glow:
            p.set(hx + 2, hy - 8, C(s["fx"])); p.set(hx - 1, hy - 10, C(s["fx"]))
    elif kind == "shield":
        p.rect(hx - 3, hy - 4, 7, 8, C(s["sec"]))
        p.rect(hx - 2, hy - 3, 5, 6, C(s["main"]))
        p.rect(hx, hy - 3, 1, 6, gold); p.rect(hx - 2, hy - 1, 5, 1, gold)


def hair_back(p, s, f, bob):
    hc = C(s["hair"])
    st = s["hair_style"]
    if st == "long":
        p.rect(8, 9 + bob, 16, 13, shade(hc, 0.85))
    if st == "ponytail":
        sway = [0, 1, 0, -1][f % 4]
        p.ellipse(25 + sway * 0.5, 13 + bob, 2.5, 5, shade(hc, 0.9))
        p.ellipse(26 + sway, 18 + bob, 1.8, 3, shade(hc, 0.8))


def head(p, s, bob, eyes="open", look=0, mouth="smile", tilt=0):
    sk, hc = C(s["skin"]), C(s["hair"])
    ox = tilt
    # Head shape and face.
    p.ellipse(16 + ox, 11 + bob, 8, 7.2, sk)
    for y in range(4, 19):
        for x in range(20, 26):
            c = p.get(x + ox, y + bob)
            if c == sk and x >= 22:
                p.set(x + ox, y + bob, shade(sk, 0.9))
    st = s["hair_style"]
    hl = mix(hc, WHITE, 0.35)
    # Hair cap with bangs: the cap stops above the eyes.
    for y in range(1, 10):
        for x in range(6, 27):
            dx, dy = (x + 0.5 - 16) / 8.7, (y + 0.5 - 9.5) / 7.6
            if dx * dx + dy * dy <= 1 and y <= 8:
                p.set(x + ox, y + bob, hc if x < 22 else shade(hc, 0.88))
    bang = [2, 1, 2, 2, 1, 0, 1, 2, 1, 1, 2, 1, 0, 1, 2, 2, 1]
    for x in range(8, 25):
        for y in range(9, 9 + bang[x - 8]):
            p.set(x + ox, y + bob, hc if x < 22 else shade(hc, 0.88))
    side = {"long": 12, "bob": 7, "ponytail": 6, "short": 3, "spiky": 4, "bun": 5}[st]
    p.rect(7 + ox, 8 + bob, 2, side, hc); p.rect(23 + ox, 8 + bob, 2, side, shade(hc, 0.85))
    if st == "spiky":
        for (x, h) in ((8, 3), (11, 4), (14, 5), (17, 4), (20, 4), (23, 2)):
            for i in range(h):
                p.set(x + ox + i // 2, 2 - i + bob, hc); p.set(x + 1 + ox + i // 2, 2 - i + bob, hc)
    if st == "bun":
        p.ellipse(16 + ox, 1.5 + bob, 3.6, 2.6, hc)
    for x in range(11, 18):
        p.set(x + ox, 3 + bob, hl)
    p.set(10 + ox, 4 + bob, hl)
    # Eyes: 2x3, dark lid, iris with a white glint.
    ex = [11 + ox + look, 19 + ox + look]
    ec = C(s["eyes"])
    for x in ex:
        y = 11 + bob
        if eyes == "open":
            p.rect(x, y, 2, 1, INK); p.set(x, y + 1, WHITE); p.set(x + 1, y + 1, ec)
            p.set(x, y + 2, ec); p.set(x + 1, y + 2, shade(ec, 0.7))
        elif eyes == "up":
            p.rect(x, y - 1, 2, 1, INK); p.set(x, y, ec); p.set(x + 1, y, WHITE); p.rect(x, y + 1, 2, 1, shade(ec, 0.7))
        elif eyes == "closed":
            p.rect(x, y + 2, 2, 1, INK)
        elif eyes == "happy":
            p.set(x, y + 2, INK); p.set(x + 1, y + 1, INK); p.set(x + 2, y + 2, INK)
        elif eyes == "fierce":
            p.set(x, y, INK); p.set(x + 1, y + 1, INK) if x == ex[0] else p.set(x, y + 1, INK)
            p.set(x + 1, y, INK) if x != ex[0] else None
            p.rect(x, y + 2, 2, 1, ec)
    # Blush and mouth.
    p.rect(9 + ox, 14 + bob, 2, 1, C("#ffa8b4")); p.rect(21 + ox, 14 + bob, 2, 1, C("#ffa8b4"))
    if mouth == "smile":
        p.set(16 + ox, 15 + bob, C("#b84a5a"))
    elif mouth == "open":
        p.set(15 + ox, 15 + bob, C("#b84a5a")); p.set(16 + ox, 15 + bob, C("#b84a5a")); p.set(15 + ox, 16 + bob, C("#ff8a9a")); p.set(16 + ox, 16 + bob, C("#ff8a9a"))
    elif mouth == "o":
        p.set(16 + ox, 16 + bob, C("#b84a5a"))
    elif mouth == "flat":
        p.set(15 + ox, 15 + bob, C("#b84a5a")); p.set(16 + ox, 15 + bob, C("#b84a5a"))
    if s.get("beard"):
        bc = C(s["hair"])
        p.ellipse(16 + ox, 16 + bob, 6.5, 3.6, bc)
        p.set(16 + ox, 15 + bob, C("#b84a5a"))
        p.rect(13 + ox, 14 + bob, 6, 1, bc)
    # Headgear.
    hg = s.get("head")
    if hg == "wizard":
        hat, band = C(s["main"]), C(s["acc"])
        p.ellipse(16 + ox, 4.5 + bob, 11, 2.0, shade(hat, 0.85))
        for i in range(10):
            w = max(1, 6 - i * 0.6)
            p.rect(16 - w + ox + i * 0.45, 3 - i + bob, w * 2, 1, hat)
        p.rect(10 + ox, 3 + bob, 12, 1, band)
        p.set(22 + ox, -4 + bob + 1, band)
    elif hg == "witch":
        hat = C(s["sec"])
        p.ellipse(16 + ox, 4.5 + bob, 11, 2.0, hat)
        for i in range(8):
            w = max(1, 5.5 - i * 0.7)
            p.rect(16 - w + ox - i * 0.4, 3 - i + bob, w * 2, 1, hat)
        p.rect(11 + ox, 3 + bob, 10, 1, C(s["acc"]))
    elif hg == "cat":
        for (x0, d) in ((9, 1), (21, -1)):
            for i in range(4):
                p.rect(x0 + ox + (i if d > 0 else 0) * 0, 3 - i + bob, 3 - (i // 2), 1, C(s["hair"]))
            p.set(x0 + 1 + ox, 3 + bob, C("#ffc8dc"))
    elif hg == "horned":
        p.ellipse(16 + ox, 6 + bob, 8.2, 3.6, C("#9aa4b1"))
        p.rect(8 + ox, 7 + bob, 17, 2, C("#7d8794"))
        for i in range(4):
            p.set(6 - i // 2 + ox, 6 - i + bob, C("#efe6cf")); p.set(26 + i // 2 + ox, 6 - i + bob, C("#efe6cf"))
    elif hg == "hood":
        hood = C(s["main"])
        for y in range(2, 18):
            for x in range(5, 28):
                inside_head = ((x + 0.5 - 16 - ox) / 9.6) ** 2 + ((y + 0.5 - 10.5 - bob) / 8.4) ** 2 <= 1
                face = ((x + 0.5 - 16 - ox) / 6.6) ** 2 + ((y + 0.5 - 12.5 - bob) / 6) ** 2 <= 1
                if inside_head and not face:
                    p.set(x, y, hood if x < 22 + ox else shade(hood, 0.82))
    elif hg == "mask":
        p.rect(9 + ox, 14 + bob, 14, 3, C(s["sec"]))
        p.rect(8 + ox, 7 + bob, 17, 2, C(s["acc"]))
        p.set(25 + ox, 8 + bob, C(s["acc"])); p.set(26 + ox, 9 + bob, C(s["acc"]))
    elif hg == "helmet":
        hm = C("#c8d0dc")
        for y in range(1, 10):
            for x in range(6, 27):
                if ((x + 0.5 - 16) / 9) ** 2 + ((y + 0.5 - 9) / 7.5) ** 2 <= 1:
                    p.set(x + ox, y + bob, hm if x < 22 else shade(hm, 0.85))
        p.rect(7 + ox, 8 + bob, 18, 2, shade(hm, 0.8))
        p.rect(7 + ox, 9 + bob, 2, 6, hm); p.rect(23 + ox, 9 + bob, 2, 6, shade(hm, 0.85))
        for i in range(5):
            p.rect(15 + ox + i // 2, 1 - i // 2 + bob + i, 2, 1, C(s["sec"]))
        p.rect(14 + ox, 0 + bob, 4, 2, C(s["sec"]))


def body(p, s, bob, legs=(0, 0), arms=((0, 0), (0, 0)), lean=0, sit=False):
    main, sec, acc = C(s["main"]), C(s["sec"]), C(s["acc"])
    lc, bc, sk = C(s["legs"]), C(s["boots"]), C(s["skin"])
    by = 18 + bob
    if sit:
        p.rect(11, by + 6, 10, 3, lc)
        p.rect(9, by + 8, 4, 2, bc); p.rect(19, by + 8, 4, 2, bc)
    else:
        for (x0, dy) in ((12, legs[0]), (17, legs[1])):
            p.rect(x0 + lean, by + 6 - dy, 3, 4, lc)
            p.rect(x0 - (1 if x0 == 12 else 0) + lean, by + 9 - dy, 4, 2, bc)
    # Torso.
    p.rect(11 + lean, by, 10, 7, main)
    p.rect(18 + lean, by, 3, 7, shade(main, 0.84))
    p.rect(11 + lean, by + 4, 10, 1, sec)
    p.set(15 + lean, by + 4, acc); p.set(16 + lean, by + 4, acc)
    p.rect(14 + lean, by, 4, 1, sec)
    if s["id"] in ("kael", "momo", "lumi"):
        p.rect(10 + lean, by + 5, 12, 3, main)
        p.rect(18 + lean, by + 5, 4, 3, shade(main, 0.84))
        p.rect(10 + lean, by + 7, 12, 1, sec)
    # Arms: (dx, dy) offsets of each hand from rest.
    hands = []
    for side, (dx, dy) in ((0, arms[0]), (1, arms[1])):
        ax = 9 if side == 0 else 21
        p.rect(ax + lean, by + 1, 2, 3, main if side == 0 else shade(main, 0.84))
        hx, hy = ax + lean + dx + (0 if side == 0 else 1), by + 5 + dy
        p.line(ax + lean + (1 if side == 0 else 0), by + 3, hx, hy - 1, main if side == 0 else shade(main, 0.84))
        p.set(hx, hy, sk); p.set(hx, hy - 1, sk) if dy < -2 else None
        hands.append((hx, hy))
    return hands


def frame(s, row, f):
    p = Pix(CELL, CH)
    p.oy = CH - CELL
    tool = s["tool"]
    if row == "idle":
        bob = [0, 0, 1, 1][f]
        hair_back(p, s, f, bob)
        hands = body(p, s, bob // 1)
        head(p, s, bob, eyes="closed" if f == 3 else "open")
        draw_tool(p, tool, hands[1][0] + 1, hands[1][1], 20 if tool not in ("book", "potion", "shield") else 0, s)
    elif row in ("walk_r",):
        bob = [0, -1, 0, -1][f]
        legs = [(2, 0), (0, 0), (0, 2), (0, 0)][f]
        arms = [((1, -1), (-1, 1)), ((0, 0), (0, 0)), ((-1, 1), (1, -1)), ((0, 0), (0, 0))][f]
        hair_back(p, s, f, bob)
        hands = body(p, s, bob, legs=legs, arms=arms)
        head(p, s, bob, look=1)
        draw_tool(p, tool, hands[1][0] + 1, hands[1][1], 35 if tool not in ("book", "potion", "shield") else 0, s)
    elif row == "work":
        # Melee swings; casters channel.
        if tool in ("staff", "book", "potion"):
            bob = [0, -1, -1, 0][f]
            hair_back(p, s, f, bob)
            hands = body(p, s, bob, arms=((0, 0), (1, -5)))
            head(p, s, bob, eyes="fierce", mouth="o")
            draw_tool(p, tool, hands[1][0], hands[1][1], 15, s, glow=f in (1, 2))
            for i, (x, y) in enumerate(((27, 4), (29, 9), (25, 1), (30, 13))):
                if (i + f) % 2 == 0:
                    p.set(x, y + bob, C(s["fx"]))
        else:
            angs = [-40, 10, 120, 60]
            lean = [0, 0, 1, 1][f]
            dy = [-6, -7, -1, -3][f]
            hair_back(p, s, f, 0)
            hands = body(p, s, 0, legs=(0, 1 if f == 2 else 0), arms=((0, 0), (1, dy)), lean=lean)
            head(p, s, 0, eyes="fierce", mouth="open" if f == 2 else "flat", tilt=lean)
            draw_tool(p, tool, hands[1][0], hands[1][1], angs[f] if tool != "bow" else 90, s)
            if f == 2:
                for t in range(7):
                    a = math.radians(40 + t * 15)
                    p.set(round(22 + math.sin(a) * 9), round(17 - math.cos(a) * 9), C(s["fx"]))
    elif row == "happy":
        bob = [0, -2, -3, -1][f]
        hair_back(p, s, f, bob)
        body(p, s, bob, arms=((-3, -9), (3, -9)), legs=(1, 1) if f in (1, 2) else (0, 0))
        head(p, s, bob, eyes="happy", mouth="open")
        for i, (x, y) in enumerate(((4, 6), (28, 4), (3, 16), (29, 15))):
            if (i + f) % 2:
                p.set(x, y, C("#ffd23f")); p.set(x + 1, y, C("#fff3a8")); p.set(x, y + 1, C("#fff3a8"))
    elif row == "blocked":
        bob = [0, 0, 1, 0][f]
        hair_back(p, s, f, bob)
        body(p, s, bob, arms=((0, 0), (-4, -4)))
        head(p, s, bob, eyes="up", mouth="o", tilt=[0, 1, 1, 0][f])
        p.set(25, 7 + bob + f % 2, C("#7fd4ff")); p.set(25, 8 + bob + f % 2, C("#bfeaff"))
    elif row == "sleep":
        bob = [3, 3, 4, 4][f]
        hair_back(p, s, f, bob)
        body(p, s, bob, sit=True)
        head(p, s, bob, eyes="closed", mouth="o" if f > 1 else "smile", tilt=-1)
    p.outline()
    p.oy = 0
    return p


for s in HEROES:
    atlas = Pix(CELL * 4, CH * len(ROWS))
    for r, row in enumerate(ROWS):
        for f in range(4):
            if row == "walk_l":
                cell = frame(s, "walk_r", f).flipped()
            else:
                cell = frame(s, row, f)
            atlas.blit(cell, f * CELL, r * CH)
    atlas.png(os.path.join(OUT, f"{s['id']}-{VER}.png"), scale=4)
    # A mirrored atlas for heroes facing left (work, idle...).
    flip = Pix(CELL * 4, CH * len(ROWS))
    for r in range(len(ROWS)):
        for f in range(4):
            c = Pix(CELL, CH)
            for y in range(CH):
                c.p[y] = list(reversed(atlas.p[r * CH + y][f * CELL:(f + 1) * CELL]))
            flip.blit(c, f * CELL, r * CH)
    flip.png(os.path.join(OUT, f"{s['id']}-l-{VER}.png"), scale=4)
print("heroes", len(HEROES))

# Contact sheet for review: idle, walk, work x2, happy, blocked, sleep for every hero.
sheet = Pix(CELL * 7, CH * len(HEROES))
for i, s in enumerate(HEROES):
    for j, (row, f) in enumerate((("idle", 0), ("walk_r", 0), ("work", 0), ("work", 2), ("happy", 2), ("blocked", 0), ("sleep", 0))):
        sheet.blit(frame(s, row, f), j * CELL, i * CH)
sheet.png(os.path.join(os.path.dirname(OUT.rstrip("/")) or ".", "sheet.png"), scale=3)
