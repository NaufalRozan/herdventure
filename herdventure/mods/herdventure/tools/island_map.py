"""The walk graph and places of the generated island, in preview pixels (1200 px wide).

usage: python3 island_map.py OUT.js [ISLAND_W ISLAND_H] [--plot SRC_PREVIEW.png OUT.png]
Writes art/island-hd.js in art units (WORLD_W across the picture)."""
import json, sys

PREVIEW_W = 1200
WORLD_W = 316  # art units across the island picture, whatever its pixel size
N = {
    "guild": (600, 169), "stairs_top": (600, 180), "stairs": (600, 240),
    "plaza_n": (600, 268), "plaza_w": (502, 312), "plaza_e": (702, 316), "plaza_s": (600, 372),
    "plaza_nw": (532, 282), "plaza_ne": (668, 282), "plaza_sw": (526, 352), "plaza_se": (676, 356),
    "board": (722, 286), "tavern_y": (330, 312), "tavern": (300, 290), "table": (392, 300),
    "west": (420, 322), "fire": (372, 394), "pond": (468, 425),
    "east": (775, 322), "forge_y": (850, 300), "forge": (885, 292),
    "tower_path": (815, 232), "tower": (858, 200),
    "arena_gate": (790, 390), "arena": (860, 420),
    "garden_w": (530, 232), "garden_e": (690, 232),
    "south": (600, 410), "steps": (600, 470), "dock_top": (600, 545), "dock": (632, 585),
}
E = [("guild", "stairs_top"), ("stairs_top", "stairs"), ("stairs", "plaza_n"),
     ("plaza_n", "plaza_nw"), ("plaza_nw", "plaza_w"), ("plaza_w", "plaza_sw"), ("plaza_sw", "plaza_s"),
     ("plaza_s", "plaza_se"), ("plaza_se", "plaza_e"), ("plaza_e", "plaza_ne"), ("plaza_ne", "plaza_n"),
     ("plaza_ne", "board"), ("board", "east"), ("stairs", "garden_w"), ("stairs", "garden_e"),
     ("plaza_e", "east"), ("east", "forge_y"), ("forge_y", "forge"), ("east", "tower_path"), ("tower_path", "tower"),
     ("plaza_se", "arena_gate"), ("east", "arena_gate"), ("arena_gate", "arena"),
     ("plaza_w", "west"), ("plaza_nw", "west"), ("west", "table"), ("west", "tavern_y"), ("tavern_y", "tavern"),
     ("tavern_y", "fire"), ("plaza_sw", "pond"), ("fire", "pond"),
     ("plaza_s", "south"), ("south", "steps"), ("steps", "dock_top"), ("dock_top", "dock")]
FIGHT = [(810, 434), (988, 434), (870, 494), (932, 494), (862, 394), (940, 394), (808, 474), (990, 474)]
BOSS = (900, 448)
FOUNTAIN = (596, 345)
BOARD = (722, 286)
FIRE = (318, 440)
WANDER = ["plaza_n", "plaza_w", "plaza_e", "plaza_s", "plaza_nw", "plaza_se", "table", "tavern_y", "west",
          "pond", "south", "dock", "garden_w", "garden_e", "stairs", "guild", "tower", "forge_y"]


def main():
    a = sys.argv[1:]
    out = a[0]
    iw, ih = (int(a[1]), int(a[2])) if len(a) > 2 and not a[1].startswith("--") else (1264, 848)
    k = WORLD_W / PREVIEW_W
    art = lambda p: [round(p[0] * k, 1), round(p[1] * k, 1)]
    meta = {
        "ver": "hd2", "w": WORLD_W, "h": round(WORLD_W * ih / iw, 1), "hero": 0.56,
        "nodes": {n: art(p) for n, p in N.items()}, "edges": E,
        "boss": {"x": art(BOSS)[0], "y": art(BOSS)[1], "w": 23, "h": 23},
        "fight": [art(p) for p in FIGHT], "board": art(BOARD), "fire": art(FIRE), "fountain": art(FOUNTAIN),
        "wander": WANDER, "drawn": True,
    }
    open(out, "w").write("// Written by tools/island_map.py: the generated island's walk graph and places (WORLD_W art units across).\n"
                         "export default " + json.dumps(meta, indent=1) + ";\n")
    if "--plot" in a:
        sys.path.insert(0, __file__.rsplit("/", 1)[0])
        from slice import read_png, write_png
        src, dst = a[a.index("--plot") + 1], a[a.index("--plot") + 2]
        w, h, px = read_png(src)
        f = w / PREVIEW_W
        def dot(p, c, r=5):
            for dy in range(-r, r + 1):
                for dx in range(-r, r + 1):
                    if dx * dx + dy * dy <= r * r:
                        x, y = int(p[0] * f + dx), int(p[1] * f + dy)
                        if 0 <= x < w and 0 <= y < h: px[y][x] = c
        for u, v in E:
            p, q = N[u], N[v]
            for i in range(60):
                t = i / 59
                dot((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), (255, 255, 255, 255), 1)
        for p in N.values(): dot(p, (255, 0, 255, 255))
        for p in FIGHT: dot(p, (255, 60, 60, 255))
        dot(BOSS, (255, 255, 0, 255), 8); dot(BOARD, (0, 255, 255, 255), 6); dot(FIRE, (255, 140, 0, 255), 6)
        write_png(dst, w, h, px)
    print("ok", out)


main()
