// Written by tools/island_map.py: the generated island's walk graph and places (WORLD_W art units across).
export default {
 "ver": "hd2",
 "w": 316,
 "h": 176.4,
 "hero": 0.56,
 "nodes": {
  "guild": [
   158.0,
   44.5
  ],
  "stairs_top": [
   158.0,
   47.4
  ],
  "stairs": [
   158.0,
   63.2
  ],
  "plaza_n": [
   158.0,
   70.6
  ],
  "plaza_w": [
   132.2,
   82.2
  ],
  "plaza_e": [
   184.9,
   83.2
  ],
  "plaza_s": [
   158.0,
   98.0
  ],
  "plaza_nw": [
   140.1,
   74.3
  ],
  "plaza_ne": [
   175.9,
   74.3
  ],
  "plaza_sw": [
   138.5,
   92.7
  ],
  "plaza_se": [
   178.0,
   93.7
  ],
  "board": [
   190.1,
   75.3
  ],
  "tavern_y": [
   86.9,
   82.2
  ],
  "tavern": [
   79.0,
   76.4
  ],
  "table": [
   103.2,
   79.0
  ],
  "west": [
   110.6,
   84.8
  ],
  "fire": [
   98.0,
   103.8
  ],
  "pond": [
   123.2,
   111.9
  ],
  "east": [
   204.1,
   84.8
  ],
  "forge_y": [
   223.8,
   79.0
  ],
  "forge": [
   233.0,
   76.9
  ],
  "tower_path": [
   214.6,
   61.1
  ],
  "tower": [
   225.9,
   52.7
  ],
  "arena_gate": [
   208.0,
   102.7
  ],
  "arena": [
   226.5,
   110.6
  ],
  "garden_w": [
   139.6,
   61.1
  ],
  "garden_e": [
   181.7,
   61.1
  ],
  "south": [
   158.0,
   108.0
  ],
  "steps": [
   158.0,
   123.8
  ],
  "dock_top": [
   158.0,
   143.5
  ],
  "dock": [
   166.4,
   154.0
  ]
 },
 "edges": [
  [
   "guild",
   "stairs_top"
  ],
  [
   "stairs_top",
   "stairs"
  ],
  [
   "stairs",
   "plaza_n"
  ],
  [
   "plaza_n",
   "plaza_nw"
  ],
  [
   "plaza_nw",
   "plaza_w"
  ],
  [
   "plaza_w",
   "plaza_sw"
  ],
  [
   "plaza_sw",
   "plaza_s"
  ],
  [
   "plaza_s",
   "plaza_se"
  ],
  [
   "plaza_se",
   "plaza_e"
  ],
  [
   "plaza_e",
   "plaza_ne"
  ],
  [
   "plaza_ne",
   "plaza_n"
  ],
  [
   "plaza_ne",
   "board"
  ],
  [
   "board",
   "east"
  ],
  [
   "stairs",
   "garden_w"
  ],
  [
   "stairs",
   "garden_e"
  ],
  [
   "plaza_e",
   "east"
  ],
  [
   "east",
   "forge_y"
  ],
  [
   "forge_y",
   "forge"
  ],
  [
   "east",
   "tower_path"
  ],
  [
   "tower_path",
   "tower"
  ],
  [
   "plaza_se",
   "arena_gate"
  ],
  [
   "east",
   "arena_gate"
  ],
  [
   "arena_gate",
   "arena"
  ],
  [
   "plaza_w",
   "west"
  ],
  [
   "plaza_nw",
   "west"
  ],
  [
   "west",
   "table"
  ],
  [
   "west",
   "tavern_y"
  ],
  [
   "tavern_y",
   "tavern"
  ],
  [
   "tavern_y",
   "fire"
  ],
  [
   "plaza_sw",
   "pond"
  ],
  [
   "fire",
   "pond"
  ],
  [
   "plaza_s",
   "south"
  ],
  [
   "south",
   "steps"
  ],
  [
   "steps",
   "dock_top"
  ],
  [
   "dock_top",
   "dock"
  ]
 ],
 "boss": {
  "x": 237.0,
  "y": 118.0,
  "w": 23,
  "h": 23
 },
 "fight": [
  [
   213.3,
   114.3
  ],
  [
   260.2,
   114.3
  ],
  [
   229.1,
   130.1
  ],
  [
   245.4,
   130.1
  ],
  [
   227.0,
   103.8
  ],
  [
   247.5,
   103.8
  ],
  [
   212.8,
   124.8
  ],
  [
   260.7,
   124.8
  ]
 ],
 "board": [
  190.1,
  75.3
 ],
 "fire": [
  83.7,
  115.9
 ],
 "fountain": [
  156.9,
  90.8
 ],
 "wander": [
  "plaza_n",
  "plaza_w",
  "plaza_e",
  "plaza_s",
  "plaza_nw",
  "plaza_se",
  "table",
  "tavern_y",
  "west",
  "pond",
  "south",
  "dock",
  "garden_w",
  "garden_e",
  "stairs",
  "guild",
  "tower",
  "forge_y"
 ],
 "drawn": true
};
