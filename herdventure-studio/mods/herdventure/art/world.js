// Written by world.py: the island's size (art px), walk graph, places and boss spot.
export default {
 "ver": "2",
 "w": 320,
 "h": 210,
 "scale": 4,
 "nodes": {
  "plaza_n": [
   160,
   92
  ],
  "plaza_s": [
   160,
   134
  ],
  "plaza_w": [
   130,
   113
  ],
  "plaza_e": [
   190,
   113
  ],
  "guild": [
   160,
   70
  ],
  "tavern": [
   62,
   90
  ],
  "tavern_y": [
   90,
   100
  ],
  "forge": [
   258,
   88
  ],
  "forge_y": [
   232,
   96
  ],
  "tower": [
   212,
   80
  ],
  "board": [
   192,
   104
  ],
  "arena_gate": [
   214,
   140
  ],
  "arena": [
   238,
   146
  ],
  "fire": [
   100,
   156
  ],
  "fire_n": [
   112,
   140
  ],
  "pond": [
   64,
   142
  ],
  "dock": [
   160,
   182
  ],
  "south": [
   160,
   160
  ],
  "market_w": [
   126,
   164
  ],
  "market_e": [
   204,
   166
  ]
 },
 "edges": [
  [
   "plaza_n",
   "plaza_w"
  ],
  [
   "plaza_n",
   "plaza_e"
  ],
  [
   "plaza_s",
   "plaza_w"
  ],
  [
   "plaza_s",
   "plaza_e"
  ],
  [
   "plaza_n",
   "guild"
  ],
  [
   "plaza_w",
   "tavern_y"
  ],
  [
   "tavern_y",
   "tavern"
  ],
  [
   "plaza_e",
   "board"
  ],
  [
   "board",
   "tower"
  ],
  [
   "plaza_e",
   "forge_y"
  ],
  [
   "forge_y",
   "forge"
  ],
  [
   "plaza_e",
   "arena_gate"
  ],
  [
   "plaza_s",
   "arena_gate"
  ],
  [
   "arena_gate",
   "arena"
  ],
  [
   "plaza_w",
   "fire_n"
  ],
  [
   "fire_n",
   "fire"
  ],
  [
   "fire_n",
   "pond"
  ],
  [
   "tavern_y",
   "pond"
  ],
  [
   "plaza_s",
   "south"
  ],
  [
   "south",
   "dock"
  ],
  [
   "south",
   "market_w"
  ],
  [
   "south",
   "market_e"
  ],
  [
   "market_w",
   "fire"
  ],
  [
   "market_e",
   "arena_gate"
  ]
 ],
 "boss": {
  "x": 254,
  "y": 130,
  "w": 64,
  "h": 60
 },
 "fight": [
  [
   226,
   140
  ],
  [
   238,
   149
  ],
  [
   254,
   152
  ],
  [
   270,
   149
  ],
  [
   282,
   140
  ],
  [
   224,
   128
  ],
  [
   284,
   128
  ],
  [
   246,
   155
  ]
 ],
 "fire": [
  100,
  150
 ],
 "board": [
  192,
  100
 ],
 "pond": [
  40,
  146
 ],
 "labels": {
  "Guild Hall": [
   160,
   18
  ],
  "Tavern": [
   62,
   46
  ],
  "Forge": [
   258,
   42
  ],
  "Menara Mage": [
   212,
   8
  ],
  "Arena": [
   250,
   106
  ],
  "Quest": [
   192,
   80
  ],
  "Api Unggun": [
   100,
   168
  ],
  "Dermaga": [
   160,
   200
  ]
 },
 "wander": [
  "plaza_n",
  "plaza_s",
  "plaza_w",
  "plaza_e",
  "tavern",
  "pond",
  "dock",
  "market_w",
  "market_e",
  "fire_n",
  "guild",
  "tower"
 ],
 "smoke": [
  273,
  26
 ],
 "torches": []
};
