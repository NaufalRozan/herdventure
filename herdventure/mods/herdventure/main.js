// Herdventure: one island where every agent of every space lives as a chibi hero.
//   working  - walks to the arena and fights the Slime King (its HP drops with every hit)
//   blocked  - stands at the quest board with a "!" bubble; a click opens the dialogue
//   done     - cheers, then waits around the fountain with a check mark
//   idle     - wanders the island; after a long idle it sleeps by the campfire
// Frames come from atlas sheets (sprites.js), stepped by one timer that only
// re-renders when some frame changed; walks are native left/top transitions.
// Props: { part: "world" } (default) the island, { part: "roster" } the hero list,
// { dialog: true, terminal } the dialogue overlay (dialog.js).
// { watch: task } the helper modal for a background command or built-in sub-agent (watch.js).

import { View, div, image, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, run, theme, props, openOverlay, nextCommand, settings, window, exec, shared, setShared } from "herdr";
import W0 from "./art/world.js";
import WI from "./art/island-hd.js";
import HD from "./art/hd.js";
import FX from "./art/fx.js";
import { party, pollTasks, openHelper, sinceLabel, heroOf, nextHero, sprite, box, clean, alpha, DUR, ART, TOOLS, liveAgents, demoOn, isDemo } from "./sprites.js";
import { Dialogue, button } from "./dialog.js";
import { Watch } from "./watch.js";
import { tr, lang, setLang } from "./i18n.js";
import { guild, change, dressOf, owns, earn, leads, record, migrate, DYES } from "./guild.js";
import { Shop, fame } from "./shop.js";

const HEAD = "Luminari";
// The generated (HD) island when there is one, else the drawn 320x210 one.
const W = HD.island ? WI : W0;
const SPEED = 24; // art px per second
const BOSS_HP = 900;
// One animation clock for the whole island: every frame (heroes, helpers, the boss, minions,
// effects) changes only on its beats, and every duration is a whole number of beats, so the
// island redraws at most once a beat (each redraw repaints the whole window): 5 a second in a
// fight, under 2 when all is calm. Twice as slow when the window is in the background.
const STEP = 200;
const beats = (ms) => Math.max(1, Math.ceil(ms / STEP)) * STEP;
const stepOf = (t) => Math.floor(t / STEP) * STEP;
// Helper formation slots behind the owner: [back, down] in helper widths (see placeHelpers).
const SLOTS = [[1.0, 0.8], [1.0, -0.8], [1.9, 0.0], [0.1, 1.6], [0.1, -1.6], [1.9, 1.6], [1.9, -1.6],
  [-0.8, 1.6], [-0.8, -1.6], [2.8, 0.8], [2.8, -0.8], [1.0, 2.4], [1.0, -2.4], [-1.6, 0.8], [-1.6, -0.8], [3.7, 0.0]];
// Ground a helper may stand on: near the walk graph, or on the boss arena.
const SEGS = (W.edges ?? []).map(([a, b]) => [W.nodes[a], W.nodes[b]]).filter(([a, b]) => a && b);
function onGround(x, y) {
  const dx = (x - W.boss.x) / 38, dy = (y - (W.boss.y + 2)) / 23;  // the arena and the grass around it
  if (dx * dx + dy * dy <= 1) return true;
  // Not in the fountain's basin (the picture's basin: about 32 x 22 art px, just above its front point).
  if (W.fountain) { const fx = (x - W.fountain[0]) / 16, fy = (y - (W.fountain[1] - 5.5)) / 11; if (fx * fx + fy * fy <= 1) return false; }
  for (const [[ax, ay], [bx, by]] of SEGS) {
    const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l));
    // Above a path (up the picture) are walls and roofs: much less room there than below it.
    const dy = y - ay - u * vy;
    if (Math.hypot(x - ax - u * vx, dy * (dy < 0 ? 3 : 1.4)) <= 9) return true;
  }
  return false;
}
const MAX_SHOWN = 6;
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const blend = (a, b) => "#" + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("");
// Calm poses breathe slower: fewer redraws while nobody is working.
const CALM = { idle: 600, sleep: 800, blocked: 400, happy: 400 };
const frameMs = (row) => beats(Math.max(DUR[row] ?? STEP, CALM[row] ?? 0));
// Max HP grows 12% of the first level's for every level gained.
const bossMax = (lv) => Math.round(BOSS_HP * (1 + 0.12 * (lv - 1)));
const short = (n) => (n >= 10000 ? `${(n / 1000).toFixed(0)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.max(0, Math.ceil(n))}`);
// The generated boss faces right; its -l sheet faces left.
const BOSS_NATIVE = 1;
const SLEEP_AFTER = 8 * 60 * 1000;
const BOSS_ROW = { idle: 0, attack: 1, hurt: 2 };
const BOSS_DUR = { idle: 600, attack: 200, hurt: 200 };  // idle on the calm beat of the heroes
// Attack effects (art/fx.js atlases: rows travel, impact, skill; 4 frames; pointing right).
//   shot  - the travel row flies from the hero to the boss; the hit lands when it arrives
//   melee - the travel row (a swing) plays in front of the hero; the hit lands a step later
//   blink - the travel row (a shadow puff) plays on the hero; the hit lands two steps later
//   heal  - the travel row flies to a fighting friend and the impact row heals it (to the boss if alone)
// Sizes: size (travel) and swing (melee) in hero cells, skill in boss widths. speed: art px/s of a
// shot; tip: where in its cell the shot's head is (that point is what reaches the target); arc: art
// px a shot rises at mid-flight (a lob). feet: the skill stands on the ground (rings, pillars,
// eruptions); rain: the skill falls in from above and behind (its burst sits low in the cell).
const FX_KIND = {
  rin: { kind: "melee", swing: 0.72, skill: 1.0 },
  bram: { kind: "melee", swing: 0.72, skill: 1.05, feet: true },
  zed: { kind: "blink", swing: 0.6, skill: 1.0 },
  taro: { kind: "shot", speed: 190, size: 0.5, tip: 0.7, skill: 1.0, feet: true },
  kael: { kind: "shot", speed: 170, size: 0.5, tip: 0.72, arc: 0, skill: 1.0 },
  yuki: { kind: "shot", speed: 260, size: 0.62, tip: 0.9, arc: 2.5, skill: 1.05, rain: true },
  lumi: { kind: "shot", speed: 105, size: 0.42, tip: 0.5, arc: 10, skill: 1.0, feet: true },
  momo: { kind: "heal", speed: 120, size: 0.45, tip: 0.72, arc: 3, skill: 1.0, feet: true },
};
// Helpers that join the fight (their owner at the boss, themselves at work): a lighter version of a
// hero's blow. (Pip's and Bolt's sheets don't quite match their work poses yet: see the effect prompts.)
const HELPER_KIND = {
  nori: { kind: "shot", speed: 150, size: 0.45, tip: 0.72, arc: 4, skill: 0.8 },
  kit: { kind: "shot", speed: 175, size: 0.45, tip: 0.75, arc: 2, skill: 0.8 },
  pip: { kind: "shot", speed: 140, size: 0.4, tip: 0.72, arc: 6, skill: 0.75 },
  bolt: { kind: "shot", speed: 160, size: 0.45, tip: 0.75, arc: 0, skill: 0.85 },
};
// The agents' real work, as fight events (tools/events.py, asked every few seconds):
//   test/build passed - a critical strike on the boss; its minions burst; gold
//   test/build failed - the boss gets its breath back and calls a minion
//   commit - a treasure sparkle and gold     push - fireworks and gold     error - the boss lashes out at it
const EVENTS = `exec python3 ${TOOLS}/events.py`;
const GOLD = { test: 20, build: 15, commit: 50, push: 80 };
const MINIONS = [[-15, 9], [15, 10], [0, 15], [-9, -9], [10, -10]];  // offsets from the boss
const MINION_LIFE = 120000;
// Who fights from afar: a ring outside the arena (offsets from the boss), not the melee spots.
const FAR = new Set(["yuki", "kael", "lumi", "momo"]);
// Diagonal from the melee spots (which sit level with the boss), so shots don't pass through a friend.
const FAR_SLOTS = [[-33, -12], [32, -14], [-34, 5], [31, 6], [-37, -3], [35, -4]];
// A crowd at the boss stays readable (and cheap): at most this many effects at once, three blows
// landing at a time and one skill; past that, a blow still deals its damage, just unseen (a skill
// shows as a bigger blow instead).
const FX_MAX = 12, FX_IMPACTS = 3;
// The quality setting (the island's "Quality" button; localStorage "perf", shared "herdventure.perf"
// so the HUD follows). What costs CPU is not how much is drawn but how often the window is: any
// native animation (a slide, a loop, even one tiny blinking dot) repaints the whole window at the
// screen's rate (120 a second here) for as long as it runs; a stepped frame repaints it once.
//   high     - smooth: walks, shots and numbers slide natively; every effect
//   balanced - (default) everything steps on the beat, 5 frames a second at most, no native motion
//   eco      - half the beats, no attack effects, and the island holds still while the window is
//              not the one in front
const PERF_MODES = {
  high: { max: FX_MAX, impacts: FX_IMPACTS, helpers: true, smooth: true },
  balanced: { max: 8, impacts: 2, helpers: true, smooth: false },
  eco: { max: 0, impacts: 0, helpers: false, smooth: false, eco: true },
};
const PERF_NEXT = { high: "balanced", balanced: "eco", eco: "high" };
const perf = () => { const m = shared("herdventure.perf") ?? localStorage.getItem("perf"); return PERF_MODES[m] ? m : "balanced"; };
const Q = () => PERF_MODES[perf()];  // the quality mode's settings

// ---------- the walk graph ----------
const P = W.nodes;
const ADJ = {};
for (const [a, b] of W.edges) { (ADJ[a] ??= []).push(b); (ADJ[b] ??= []).push(a); }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function nearest(pt) {
  let best = null, bd = Infinity;
  for (const [n, p] of Object.entries(P)) { const d = dist(p, pt); if (d < bd) { bd = d; best = n; } }
  return best;
}

// The points to walk from `from` to `to` along the paths.
export function route(from, to) {
  if (dist(from, to) < 26) return [to];
  const s = nearest(from), g = nearest(to);
  const d = { [s]: 0 }, prev = {}, todo = new Set(Object.keys(P));
  for (;;) {
    let u = null, ud = Infinity;
    for (const n of todo) if ((d[n] ?? Infinity) < ud) { ud = d[n]; u = n; }
    if (u === null || u === g) break;
    todo.delete(u);
    for (const v of ADJ[u] ?? []) {
      const nd = ud + dist(P[u], P[v]);
      if (nd < (d[v] ?? Infinity)) { d[v] = nd; prev[v] = u; }
    }
  }
  const nodes = [];
  for (let n = g; n !== undefined; n = prev[n]) { nodes.unshift(P[n]); if (n === s) break; }
  // Already between the first two nodes: skip going back to the first.
  if (nodes.length > 1 && dist(from, nodes[1]) < dist(nodes[0], nodes[1])) nodes.shift();
  if (nodes.length && dist(nodes.at(-1), to) < 4) nodes.pop();
  return [...nodes, to];
}

// A walk that looks walked: points as [x, y, ease]. Corners are rounded (three points on a curve
// instead of the node), the hero keeps its own lane through the crossings (lane: [dx, dy]), and
// from a standstill it speeds up over the first few steps and slows down over the last ones.
const EASE_LEN = 6;  // art px of speeding up / slowing down
function smooth(pts, from, lane, fromRest) {
  const p = [from, ...pts.map((q, i) => (i < pts.length - 1 ? [q[0] + lane[0], q[1] + lane[1]] : q))];
  const out = [];
  for (let i = 1; i < p.length; i++) {
    const B = p[i];
    if (i === p.length - 1) { out.push([B[0], B[1]]); break; }
    const A = p[i - 1], C = p[i + 1];
    const ab = dist(A, B), bc = dist(B, C);
    const r = Math.min(7, ab * 0.4, bc * 0.4);
    if (r < 1.5) { out.push([B[0], B[1]]); continue; }
    const b1 = [B[0] + ((A[0] - B[0]) / ab) * r, B[1] + ((A[1] - B[1]) / ab) * r];
    const b2 = [B[0] + ((C[0] - B[0]) / bc) * r, B[1] + ((C[1] - B[1]) / bc) * r];
    out.push(b1, [0.25 * b1[0] + 0.5 * B[0] + 0.25 * b2[0], 0.25 * b1[1] + 0.5 * B[1] + 0.25 * b2[1]], b2);
    p[i] = b2;  // the next corner measures from where this one's curve ends
  }
  const cut = (a, b, d) => { const l = dist(a, b); return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; };
  // Slowing down into the goal: the last EASE_LEN px are their own eased segment.
  const last = out.at(-1), prev = out.length > 1 ? out.at(-2) : from;
  if (dist(prev, last) > EASE_LEN * 2) out.splice(out.length - 1, 0, cut(last, prev, EASE_LEN));
  out.at(-1)[2] = "ease-out";
  // Setting off from a standstill: the first EASE_LEN px speed up.
  if (fromRest && dist(from, out[0]) > EASE_LEN * 2) out.unshift([...cut(from, out[0], EASE_LEN), "ease-in"]);
  else if (fromRest) out[0][2] = out.length > 1 ? "ease-in" : "ease-in-out";  // one short step: both
  return out;
}
// A walk as a timeline: [[x, y, t, ease]], the first point where (and when) it sets off. The
// position at any moment comes from it, easing included (an eased step takes twice as long, so
// it leaves or meets the walking speed without a jolt). The page never runs its own easing: each
// redraw aims a short linear slide at where the walker will be a moment later (aim), so walks
// don't stall at the joins between steps and nothing restarts mid-step.
const LOOK = 400;  // ms
function plan(from, pts, now, speed) {
  const out = [[from[0], from[1], now, null]];
  for (const [x, y, ease] of pts) {
    const [px, py, pt] = out.at(-1);
    const d = Math.hypot(x - px, y - py);
    if (d < 0.3) continue;
    out.push([x, y, pt + (d / speed) * 1000 * (ease ? 2 : 1), ease]);
  }
  return out.length > 1 ? out : null;
}
const shape = { "ease-in": (u) => u * u, "ease-out": (u) => 1 - (1 - u) * (1 - u), "ease-in-out": (u) => u * u * (3 - 2 * u) };
// [x, y, dx] at time `now` (dx: the step's direction, for facing).
function at(m, now) {
  const P = m.plan;
  if (!P) return [m.x, m.y, 0];
  if (now <= P[0][2]) return [P[0][0], P[0][1], 0];
  for (let i = 1; i < P.length; i++) {
    const [x1, y1, t1, ease] = P[i], [x0, y0, t0] = P[i - 1];
    if (now < t1) {
      const u = (shape[ease] ?? ((v) => v))((now - t0) / (t1 - t0));
      return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, x1 - x0];
    }
  }
  const e = P.at(-1);
  return [e[0], e[1], 0];
}
// Distance walked along a timeline by time t (eased steps included).
function arcAt(P, t) {
  let s = 0;
  for (let i = 1; i < P.length; i++) {
    const [x1, y1, t1, ease] = P[i], [x0, y0, t0] = P[i - 1], l = Math.hypot(x1 - x0, y1 - y0);
    if (t < t1) return t <= t0 ? s : s + l * (shape[ease] ?? ((v) => v))((t - t0) / (t1 - t0));
    s += l;
  }
  return s;
}
// The point `d` along a polyline of [x, y] points.
function along(pts, d) {
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (d <= l) { const u = l ? d / l : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]; }
    d -= l;
  }
  return pts.at(-1).slice(0, 2);
}
const pathLen = (pts) => pts.reduce((s, q, i) => (i ? s + dist(pts[i - 1], q) : 0), 0);
// A helper's walk after its owner's (owner plan P): it joins the owner's path at the point nearest
// to it and stays `gap` px behind the owner along it, so it can never get ahead (an owner walking
// back past it is let by first). Near the end it turns off for its own slot.
function followPlan(here, P, side, gap, slot, now, speed) {
  const O = P.map(([x, y]) => [x, y + side]);
  let k = 0;
  for (let i = 1; i < O.length; i++) if (dist(here, O[i]) < dist(here, O[k])) k = i;
  const S = pathLen(O.slice(0, k + 1)), d0 = dist(here, O[k]);
  const H = [here, ...O.slice(k)], total = pathLen(H);
  const sig = (t) => Math.max(0, Math.min(total, arcAt(P, t) - S - gap + d0));
  const end = P.at(-1)[2], cut = Math.max(now, end - 500);
  const out = [];
  for (let t = now; t < cut; t += 100) out.push([...along(H, sig(t)), t, null]);
  const q = along(H, sig(cut)), moving = sig(cut) > 0;
  out.push([q[0], q[1], cut, null]);
  const d = dist(q, slot);
  if (d > 0.3) out.push([slot[0], slot[1], cut + (d / speed) * 1000 * 2, moving ? "ease-out" : "ease-in-out"]);
  return out.length > 1 ? out : null;
}
const planEnd = (m) => (m.plan ? m.plan.at(-1)[2] : 0);
// Where to put a walker now and how long to slide there: {X, Y, dur}.
function aim(m, now, snap) {
  if (!m.plan) return { X: m.x, Y: m.y, dur: 0 };
  if (snap) { const [X, Y] = at(m, now); return { X, Y, dur: 0 }; }
  const tt = Math.min(now + LOOK, planEnd(m));
  const [X, Y] = at(m, tt);
  return { X, Y, dur: Math.max(0, tt - now) };
}

const around = (c, offs, i) => { const o = offs[i % offs.length]; const ring = Math.floor(i / offs.length); return [c[0] + o[0] + ring * 5, c[1] + o[1] + ring * 3]; };
const BOARD = [[-14, 8], [14, 8], [-26, 5], [26, 5], [0, 14], [-20, 16], [20, 16]];
const FIRE = [[-14, 1], [14, 1], [0, 11], [-10, -8], [10, -8], [-22, 8], [22, 8]];
const PLAZA = [[-22, 10], [22, 10], [-26, -4], [26, -4], [0, 22], [-13, 20], [13, 20]];
const FOUNTAIN = W.fountain ?? [160, 113];
const NARROW = new Set(["guild", "stairs", "stairs_top", "tower", "forge_y", "dock"]);

class Hero {
  constructor(addr, x, y, now) {
    this.addr = addr;
    this.x = x; this.y = y;
    this.route = []; this.seg = null;
    this.face = Math.random() < 0.5 ? 1 : -1;
    this.status = null; this.since = now;
    this.goal = null; this.wanderAt = now + 2000 + Math.random() * 6000;
    this.happyUntil = 0; this.phase = Math.floor(Math.random() * 5) * STEP;
    this.row = "idle"; this.f = -1;
    // Its own stride and its own line through the paths: nobody walks in lockstep.
    this.pace = 0.88 + Math.random() * 0.24;
    this.lane = [Math.random() * 6 - 3, Math.random() * 4 - 2];
    // The walk under way (see plan); seg is its destination {x1, y1} while it lasts. pid counts
    // walks, so its helpers know when it set off on a new one.
    this.plan = null; this.pid = 0;
    // The side its helpers stand on (-1 left, 1 right): behind where it came from. Set by walking
    // only, so turning round on the spot (to face the boss, say) doesn't send them across.
    this.back = -this.face;
  }
  moving() { return Boolean(this.plan); }
  pos(now) { return at(this, now); }
}

// Demo mode on or off, from either view's command. Every listening copy may get it, so a switch
// within 800 ms of the last one (kept in the shared value itself) is the same command.
// Buildings that open the shop, as boxes around their door nodes in art units (so they follow the
// map when the island is regenerated): [left, top, right, bottom] from the node.
const PLACES = [
  { id: "guild", node: "guild", box: [-34, -43, 34, -2], tab: "looks" },
  { id: "forge", node: "forge", box: [4, -39, 39, 1], tab: "battle" },
  { id: "board", node: "board", box: [-7, -22, 13, 2], tab: "guild" },
].filter((p) => W.nodes[p.node]);

function openShop(tab) {
  const now = Date.now();
  if (now - (shared("herdventure.shopAt") ?? 0) < 800) return;
  setShared("herdventure.shopAt", now);
  openOverlay({ mod: "herdventure", kind: "dialog", width: 760, height: 520, frame: "none", props: { shop: true, tab } });
}

function toggleDemo() {
  const now = Date.now(), v = shared("herdventure.demo");
  if (now - (typeof v === "number" ? v : v?.off ?? 0) < 800) return;
  setShared("herdventure.demo", demoOn() ? { off: now } : now);
}
// The demo's scripted fight: one event every 6 s on a working demo hero.
const DEMO_EVENTS = [
  { kind: "test", ok: true, label: "npm test" }, { kind: "build", ok: false, label: "vite build" },
  { kind: "commit", ok: true, label: "git commit" }, { kind: "test", ok: false, label: "flutter test" },
  { kind: "push", ok: true, label: "git push" }, { kind: "build", ok: true, label: "flutter build web" },
  { kind: "error", ok: false, label: "pnpm lint" },
];

class World {
  constructor(cx) {
    cx.spawn(async () => { for (;;) { const c = await nextCommand(); if (c === "demo") toggleDemo(); if (c === "shop") openShop(); } });
    this.heroes = new Map();
    this.size = { width: 400, height: 300 };
    { const lv = Number(localStorage.getItem("bossLv") ?? 1) || 1;
      this.boss = { hp: bossMax(lv), lv, face: -1, row: "idle", f: -1, hurtUntil: 0, deadUntil: 0 }; }
    // Records from before the Hall of Fame: the boss's level only rises on a kill, so lv - 1 kills.
    if (this.boss.lv > 1) change((g) => {
      if (g.stats.seeded) return false;
      g.stats.seeded = true;
      g.stats.kills = Math.max(g.stats.kills, this.boss.lv - 1);
      g.stats.bestLv = Math.max(g.stats.bestLv, this.boss.lv - 1);
    });
    this.pops = [];
    this.fxN = 0;
    this.fx = [];        // effects on screen: {hid, row, left, from, to, size, t0, dur, loop?, feet?}
    this.pending = [];   // blows on their way: {at, fn}
    this.minions = [];   // the boss's little slimes: {id, slot, t}
    migrate(localStorage.getItem("gold"));
    this.demoGold = 0;   // demo mode counts here and never touches the purse
    this.id = `${Date.now()}-${Math.random()}`;
    this.rec = { kills: 0, best: 0, dmg: {} };  // records not yet written (see flush)
    this.used = guild().use?.t ?? Date.now();   // items used before this island opened are spent
    this.potion = false;
    this.banner = null;  // {text, color, t}
    this.evSeen = new Map();  // event id -> when
    this.evQueue = [];
    this.first = true;
    // Camera: zoom over the fitted island (1 = whole island), centre in art px.
    let cam = null;
    try { cam = JSON.parse(localStorage.getItem(`cam-${W.ver}`) ?? "null"); } catch { /* none */ }
    this.cam = cam && Number.isFinite(cam.z) ? cam : null;
    this.zoomAt = 0;
    cx.timer.every(STEP, (cx) => { try { this.tick(cx); } catch (e) { if (this.err !== String(e?.stack ?? e)) { this.err = String(e?.stack ?? e); cx.notify(); } } });
  }

  visible() {
    try { return window()?.visible !== false; } catch { return true; }
  }

  // Where each status sends a hero, by its place in that status' queue.
  goalFor(h, a, i, now) {
    if (a.status === "working") {
      // Archers and casters keep their distance; blades close in on the slime.
      const B = W.boss;
      if (FAR.has(heroOf(a.address).id)) {
        const o = FAR_SLOTS[i % FAR_SLOTS.length], ring = Math.floor(i / FAR_SLOTS.length);
        return { key: `far${i}`, pt: [B.x + o[0] + Math.sign(o[0]) * ring * 5, B.y + o[1] + ring * 3] };
      }
      const f = W.fight[i % W.fight.length], ring = Math.floor(i / W.fight.length), dx = f[0] - B.x;
      return { key: `fight${i}`, pt: [B.x + dx * 0.85 + Math.sign(dx || 1) * ring * 6, f[1]] };
    }
    if (a.status === "blocked") return { key: `board${i}`, pt: around([W.board[0], W.board[1]], BOARD, i) };
    if (a.status === "done") return h.happyUntil > now ? null : { key: `plaza${i}`, pt: around(FOUNTAIN, PLAZA, i) };
    if (now - h.since > SLEEP_AFTER) return { key: `fire${i}`, pt: around([W.fire[0], W.fire[1]], FIRE, i), sleep: true };
    if (h.goal?.key?.startsWith("w") && (h.moving() || now < h.wanderAt)) return h.goal;
    const n = W.wander[Math.floor(Math.random() * W.wander.length)];
    h.wanderAt = now + 6000 + Math.random() * 10000;
    // A little off the spot, never further up (up is where walls and roofs are); on landings and
    // stairs, hardly at all.
    const wx = NARROW.has(n) ? 3 : 7;
    return { key: `w${n}${now}`, pt: [P[n][0] + (Math.random() * 2 - 1) * wx, P[n][1] + Math.random() * (NARROW.has(n) ? 1.5 : 4)] };
  }

  tick(cx) {
    // Hidden window: keep the island's state moving once a second, without drawing.
    const shown = this.visible();
    this.ticks = (this.ticks ?? 0) + 1;
    if (!shown && this.ticks % 7 !== 0) return;
    let active = true;
    try { active = window()?.active !== false; } catch { /* keep going */ }
    try { pollTasks(window()); } catch { /* keep going */ }
    if (shown && !active && this.ticks % 2) return;
    if (Q().eco && (this.ticks % 2 || (shown && !active))) return;
    const now = Date.now(), q = stepOf(now);
    const usedItem = this.items(now);
    if (now - (this.recAt ?? 0) > 30000) this.flush(now);
    const list = party().heroes;
    let dirty = usedItem;
    const seen = new Set();
    const queue = {};
    for (const a of list) {
      seen.add(a.address);
      let h = this.heroes.get(a.address);
      const qk = a.status === "working" && FAR.has(heroOf(a.address).id) ? "far" : a.status;
      const i = (queue[qk] = (queue[qk] ?? -1) + 1);
      if (!h) {
        // The first heroes appear where they belong; later recruits come off the dock.
        h = new Hero(a.address, ...(this.first ? [0, 0] : W.nodes.dock), now);
        h.status = a.status;
        this.heroes.set(a.address, h);
        if (this.first) { const g = this.goalFor(h, a, i, now) ?? { key: "p", pt: around(FOUNTAIN, PLAZA, i) }; [h.x, h.y] = g.pt; h.goal = g; }
        dirty = true;
      }
      if (h.status !== a.status) {
        if (h.status === "working" && a.status !== "working") h.happyUntil = a.status === "done" ? now + 3200 : 0;
        h.status = a.status; h.since = now;
      }
      const g = this.goalFor(h, a, i, now);
      if (g && g.key !== h.goal?.key) {
        h.goal = g;
        const moving = Boolean(h.plan);
        const from = moving ? at(h, now).slice(0, 2) : [h.x, h.y];
        h.plan = plan(from, smooth(route(from, g.pt), from, h.lane, !moving), now, SPEED * h.pace);
        [h.x, h.y] = from;
        h.seg = h.plan ? { x1: h.plan.at(-1)[0], y1: h.plan.at(-1)[1] } : null;
        if (h.plan) {
          // Arriving from the left, the helpers end up on the left (they walk in behind it).
          const e = h.plan.at(-1);
          let b = h.plan[0];
          for (const q of h.plan) if (Math.abs(q[0] - e[0]) > 2) b = q;
          if (Math.abs(b[0] - e[0]) > 2) h.back = b[0] < e[0] ? -1 : 1;
        }
        h.pid++;
        dirty = true;
      }
      // Walk: one straight segment at a time.
      if (h.plan && now >= planEnd(h)) {
        [h.x, h.y] = h.plan.at(-1); h.plan = null; h.seg = null; dirty = true;
        if (h.goal?.key?.startsWith("w")) h.wanderAt = now + 4000 + Math.random() * 9000;
      }
      if (h.plan) { const dx = at(h, now)[2]; if (Math.abs(dx) > 0.5) h.face = dx > 0 ? 1 : -1; }
      // The row it shows, and its frame from the clock.
      let row;
      if (h.seg) row = h.face > 0 ? "walk_r" : "walk_l";
      else if (h.happyUntil > now) row = "happy";
      else if (a.status === "working") {
        // Every fourth loop of the work animation is a skill burst.
        row = Math.floor((q + h.phase) / (frameMs("work") * 4)) % 4 === 3 ? "skill" : "work";
        h.face = h.x < W.boss.x ? 1 : -1;
      }
      else if (a.status === "blocked") row = "blocked";
      else if (h.goal?.sleep) row = "sleep";
      else row = "idle";
      const f = Math.floor((q + h.phase) / frameMs(row)) % 4;
      if (row !== h.row || f !== h.f) {
        if ((row === "work" || row === "skill") && f === 2 && (h.f !== 2 || row !== h.row)) this.hit(h, now, row === "skill");
        h.row = row; h.f = f; dirty = true;
      }
    }
    for (const addr of [...this.heroes.keys()]) if (!seen.has(addr)) { this.heroes.delete(addr); dirty = true; }
    this.first = false;
    if (shown) dirty = this.tickHelpers(now, q) || dirty;
    dirty = this.tickBoss(now) || dirty;
    // A pop is drawn where it starts, then once more to float off (native); then only its end redraws.
    if (this.pops.length && !Q().smooth) dirty = true;  // stepped: they rise beat by beat
    else if (this.pops.some((p) => p.drawn && !p.aimed)) dirty = true;
    if (this.pops.some((p) => now - p.t >= 1100)) { this.pops = this.pops.filter((p) => now - p.t < 1100); dirty = true; }
    if (this.pending.length) {
      const due = this.pending.filter((p) => now >= p.at);
      if (due.length) { this.pending = this.pending.filter((p) => now < p.at); for (const p of due) p.fn(); dirty = true; }
    }
    if (this.fx.length) { this.fx = this.fx.filter((e) => now < e.t0 + e.dur); dirty = true; }
    if (shown && !this.evBusy && now - (this.evAt ?? 0) >= 3000) this.pollEvents(now);
    if (this.evQueue.length) { for (const ev of this.evQueue.splice(0)) this.onEvent(ev, now); dirty = true; }
    if (this.minions.some((m) => now - m.t > MINION_LIFE)) {
      for (const m of this.minions.filter((m) => now - m.t > MINION_LIFE)) this.poof(m, now);
      this.minions = this.minions.filter((m) => now - m.t <= MINION_LIFE); dirty = true;
    }
    if (this.banner) {
      const age = now - this.banner.t;
      if (age > 4200) { this.banner = null; dirty = true; }
      else if (age > 3500 && !this.banner.fading) { this.banner.fading = true; dirty = true; }
    }
    if (dirty && shown) cx.notify();
    if (shown && !this.wasShown) cx.notify();
    this.wasShown = shown;
  }

  // Helpers walk after their owner: a beat after it sets off they take the same points it took
  // (each on its own lane, the further back in the formation the later it leaves), and on its
  // last stretch they head straight for their own slot. A slot that moves while the owner
  // stands still is walked to as well: helpers never slide.
  tickHelpers(now, q) {
    this.followers ??= new Map();
    this.placed = this.placeHelpers(now);
    let dirty = false;
    const keep = new Set();
    const nth = new Map();
    for (const it of this.placed) {
      const p = it.owner;
      const key = it.more ? `more-${it.ownerAddr}` : it.kid.t.address;
      const j = nth.get(p) ?? 0; nth.set(p, j + 1);
      keep.add(key);
      let F = this.followers.get(key);
      if (!F) {
        // A new helper turns up in its place; one whose owner is on the move turns up at the owner.
        const [x, y] = p.seg ? p.pos(now) : [it.x, it.y];
        F = { x, y, seg: null, plan: null, pid: p.pid, face: p.face, row: "", f: -1 };
        this.followers.set(key, F);
        dirty = true;
      }
      it.F = F;
      if (F.plan && now >= planEnd(F)) { [F.x, F.y] = F.plan.at(-1); F.plan = null; F.seg = null; dirty = true; }
      const side = (j % 2 ? 1 : -1) * (1 + (j >> 1)) * 1.2;
      if (F.pid !== p.pid && p.plan) {
        // The owner set off: walk after it (on a lane of one's own), ending in the slot.
        F.pid = p.pid;
        const here = F.plan ? at(F, now).slice(0, 2) : [F.x, F.y];
        F.plan = followPlan(here, p.plan, side, 9 + j * 6, [it.x, it.y], now, SPEED * p.pace); F.go = now;
        [F.x, F.y] = here;
        F.seg = F.plan ? { x1: it.x, y1: it.y } : null;
        dirty = true;
      } else if (!F.plan && !p.plan && dist([F.x, F.y], [it.x, it.y]) > 0.6) {
        // Its slot moved while the owner stands: walk there.
        F.pid = p.pid;
        F.plan = plan([F.x, F.y], [[it.x, it.y, "ease-in-out"]], now, SPEED * p.pace); F.go = now;
        F.seg = F.plan ? { x1: it.x, y1: it.y } : null;
        dirty = true;
      } else if (F.plan && !p.plan && F.seg && dist([F.seg.x1, F.seg.y1], [it.x, it.y]) > 3) {
        // The slot changed on the way: go there from here.
        const here = at(F, now).slice(0, 2);
        F.plan = plan(here, [[it.x, it.y, "ease-out"]], now, SPEED * p.pace); F.go = now;
        [F.x, F.y] = here;
        F.seg = F.plan ? { x1: it.x, y1: it.y } : null;
        dirty = true;
      }
      let walking = false;
      if (F.plan) {
        const a = at(F, now), b = at(F, now + 150);
        walking = dist(a, b) > 0.25;
        if (Math.abs(b[0] - a[0]) > 0.3) F.face = b[0] > a[0] ? 1 : -1;
      }
      if (!F.plan) F.face = p.face;
      const row = walking ? (F.face > 0 ? "walk_r" : "walk_l") : it.more ? "idle" : it.kid.status === "working" ? "work" : it.kid.status === "blocked" ? "blocked" : "idle";
      const f = Math.floor((q + j * STEP) / frameMs(row)) % 4;
      const strike = !it.more && row === "work" && f === 2 && (F.f !== 2 || F.row !== "work");
      if (!it.more && (row !== F.row || f !== F.f)) { F.row = row; F.f = f; dirty = true; }
      // At its owner's side in a fight, a working helper's swing is a blow too.
      const hk = it.more ? null : it.kid.who.id;
      if (strike && HELPER_KIND[hk] && FX.heroes?.includes(hk) && p.status === "working" && !p.plan && !F.plan)
        this.hit({ x: F.x, y: F.y, addr: it.ownerAddr, fx: hk, scale: 0.7, dmg: 0.35 }, now, Math.random() < 0.12);
      else if (it.more) F.row = row;
    }
    for (const key of [...this.followers.keys()]) if (!keep.has(key)) { this.followers.delete(key); dirty = true; }
    return dirty;
  }

  // A hero's blow: its effect, and the damage when the effect reaches the boss.
  hit(h, now, skill = false) {
    if (now < this.boss.deadUntil) return;
    const hid = h.fx ?? heroOf(h.addr).id, cfg = h.fx ? HELPER_KIND[hid] : FX_KIND[hid];
    if (!cfg || !FX.heroes?.includes(hid) || !Q().max) return this.damage(h, now, skill);
    const D = box(hid, (W.hero ?? 0.78) * (h.scale ?? 1)).w;  // its cell, in art px
    const minor = Boolean(h.fx), sk = (cfg.skill ?? 1) * (h.scale ?? 1);
    const B = W.boss, dir = h.x < B.x ? 1 : -1, left = dir < 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const chest = (x, y) => [x, y - D * 0.34];
    const me = chest(h.x, h.y);
    // Where a blow lands: somewhere on the boss's side that faces the hero.
    const spot = () => [B.x - dir * B.w * rnd(0.1, 0.32), B.y - B.h * rnd(0.25, 0.55)];
    const add = (e) => this.addFx({ hid, left, t0: now, dur: 4 * STEP, minor, ...e, to: e.to ?? e.from });
    const blow = (t, big = false) => {
      this.addFx({ hid, left, minor, row: 1, from: spot(), size: D * rnd(0.5, 0.6) * (big ? 1.4 : 1), t0: t, dur: 4 * STEP });
      this.damage(h, t, big);
    };
    if (skill) {
      // The big one, about the boss's size: on it, on the ground under it, or raining in on it
      // (under a friend, for the cleric). The damage on its third frame.
      const target = cfg.kind === "heal" ? this.friend(h) : null;
      const e = target ? { from: [target.x, target.y], size: D * 0.9, ay: 0.82 }
        : cfg.rain ? { from: [B.x, B.y - B.h * 0.4], ax: 0.76, ay: 0.76, size: B.w * sk }
        : cfg.feet ? { from: [B.x + rnd(-2, 2), B.y + 1], ay: 0.82, size: B.w * sk }
        : { from: [B.x - dir * B.w * 0.08, B.y - B.h * 0.45], size: B.w * sk };
      const shown = add({ row: 2, ...e, dur: 4 * STEP + 60, skill: true });
      if (!target) this.later(now + 2 * STEP, () => (shown ? this.damage(h, Date.now(), true) : blow(Date.now(), true)));
      return;
    }
    if (cfg.kind === "shot" || cfg.kind === "heal") {
      // Off the bow (staff, hand) and on to the target, its head first; the blow where the head lands.
      const friend = cfg.kind === "heal" ? this.friend(h) : null;
      const from = [me[0] + dir * D * 0.2, me[1]];
      const to = friend ? chest(friend.x, friend.y) : spot();
      // A beat on the bow (its launch frame), then the flight, both whole beats: it lands on a beat.
      const fly = STEP + beats(Math.max(cfg.arc > 5 ? 380 : 200, (dist(from, to) / (cfg.speed * rnd(0.92, 1.08))) * 1000));
      add({ row: 0, from, to, size: D * cfg.size * rnd(0.95, 1.05), dur: fly, loop: true, arc: cfg.arc ?? 0,
        ax: cfg.tip ?? 0.5, left: friend ? friend.x < h.x : left });
      this.later(now + fly, () => {
        const t = Date.now();
        if (friend) this.addFx({ hid, left, row: 1, from: [friend.x, friend.y], to: [friend.x, friend.y], size: D * 0.7, ay: 0.82, t0: t, dur: 4 * STEP });
        else { this.addFx({ hid, left, minor, row: 1, from: to, to, size: D * rnd(0.5, 0.6), t0: t, dur: 4 * STEP }); this.damage(h, t, false); }
      });
      return;
    }
    // melee / blink: the swing (or the puff) by the hero, then the blow on the boss.
    const blink = cfg.kind === "blink";
    const at = blink ? me : [me[0] + dir * D * 0.3, me[1] + rnd(-1.5, 1.5)];
    add({ row: 0, from: at, size: D * cfg.swing * rnd(0.94, 1.04) });
    this.later(now + (blink ? 2 * STEP : STEP), () => blow(Date.now()));
  }

  // The boss's own blow at a fighter: most of them land (it flinches back), some miss.
  bossHits(addr, now) {
    const h = this.heroes.get(addr);
    if (!h || h.status !== "working" || h.seg) return;
    const D = box(heroOf(addr).id, W.hero ?? 0.78).w;
    const miss = Math.random() < 0.25;
    if (!miss) { h.kickUntil = now + STEP + 20; h.kickDir = h.x < W.boss.x ? -1 : 1; }
    this.pops.push({ x: h.x - 4 + Math.random() * 8, y: h.y - D * 0.8, n: miss ? "MISS" : `-${4 + Math.floor(Math.random() * 9)}`, kind: miss ? "miss" : "ouch", t: now });
  }

  // Puts an effect on screen unless the crowd is already at its limits; true when shown.
  addFx(e) {
    const now = e.t0;
    const M = Q();
    if (e.minor && !M.helpers) return false;
    const live = this.fx.filter((x) => now < x.t0 + x.dur);
    if (live.length >= (e.minor ? M.max - 4 : M.max)) return false;  // helpers leave room for heroes
    if (e.skill && live.some((x) => x.skill)) return false;
    if (e.row === 1 && live.filter((x) => x.row === 1 && now - x.t0 < 2 * STEP).length >= M.impacts) return false;
    this.fx.push({ id: ++this.fxN, ...e, to: e.to ?? e.from });
    return true;
  }

  // Another hero in the fight, for the cleric to heal (none: null).
  friend(h) {
    const all = [...this.heroes.values()].filter((x) => x !== h && x.status === "working" && !x.seg);
    return all.length ? all[Math.floor(Math.random() * all.length)] : null;
  }

  later(at, fn) { this.pending.push({ at, fn }); }

  // Asks tools/events.py what the agents just ran; each event acts once. Those already old when
  // the mod starts are only noted.
  // An item used from the shop's bag (shared "use", acted on once by each island).
  items(now) {
    const u = guild().use;
    if (!u || u.t <= this.used) return false;
    this.used = u.t;
    if (u.kind === "potion") {
      this.potion = true;
      this.banner = { text: tr("item.potion.on"), color: "#ff9aa6", t: now };
    } else if (u.kind === "bomb") {
      for (const m of this.minions) this.poof(m, now);
      this.banner = { text: tr("item.bomb.on", this.minions.length), color: "#ffd23f", t: now };
      this.minions = [];
    }
    return true;
  }

  // Records go to the guild every 30 s (and soon after a kill), from the island holding the lease:
  // one small write, not one per blow.
  flush(now) {
    this.recAt = now;
    const r = this.rec;
    if (!r.kills && !Object.keys(r.dmg).length) return;
    this.rec = { kills: 0, best: 0, dmg: {} };
    if (!demoOn() && leads(this.id)) record(r);
  }

  pollEvents(now) {
    if (demoOn()) {
      this.evAt = now;
      if ((this.demoN = (this.demoN ?? 0) + 1) % 2) return;
      const ids = [...this.heroes.keys()].filter((a) => isDemo(a) && this.heroes.get(a).status === "working");
      if (!ids.length) return;
      const ev = DEMO_EVENTS[(this.demoN / 2) % DEMO_EVENTS.length];
      this.evQueue.push({ ...ev, terminal: ids[Math.floor(Math.random() * ids.length)], id: `demo${now}`, t: now });
      return;
    }
    this.evBusy = true; this.evAt = now;
    exec("/bin/sh", ["-c", EVENTS], { timeout: 8000 }).then((r) => {
      if (r.code !== 0) return;
      const list = JSON.parse(r.stdout).sort((p, q) => p.t - q.t);  // oldest first: "last" below only grows
      const t = Date.now();
      for (const ev of list) {
        if (this.evSeen.has(ev.id)) continue;
        this.evSeen.set(ev.id, ev.t);
        // Once each, across reloads too: nothing at or before the last one acted on.
        const last = Number(localStorage.getItem("evAt") ?? 0) || 0;
        if ((!this.evReady && t - ev.t > 20000) || ev.t <= last) continue;
        localStorage.setItem("evAt", String(ev.t));
        this.evQueue.push(ev);
      }
      for (const [id, at] of this.evSeen) if (t - at > 600000) this.evSeen.delete(id);
      this.evReady = true;
    }).catch(() => {}).finally(() => { this.evBusy = false; });
  }

  onEvent(ev, now) {
    const h = this.heroes.get(ev.terminal);
    if (!h) return;
    const a = liveAgents().find((x) => x.address === ev.terminal);
    const name = a?.space_name || ev.terminal;
    const b = this.boss, B = W.boss, D = box("rin", W.hero ?? 0.78).w;
    const fighting = h.status === "working" && !h.seg;
    const pop = (n, kind) => this.pops.push({ x: h.x - 6 + Math.random() * 4, y: h.y - D * 0.85, n, kind, t: now });
    const say = (text, color) => { this.banner = { text: `${name} · ${text}`, color, t: now }; };
    const gold = (n) => { if (demoOn()) this.demoGold += n; else earn(n, ev.t ?? now); pop(tr("gold", n), "gold"); };
    const common = (row, at, size, t0 = now, ay = 0.5) => FX.heroes?.includes("common") &&
      this.addFx({ hid: "common", left: false, row, from: at, to: at, size, ay, t0, dur: 4 * STEP });
    const what = ev.kind === "test" ? "test" : "build";
    if ((ev.kind === "test" || ev.kind === "build") && ev.ok) {
      // A pass: a critical strike, and every minion bursts.
      if (now >= b.deadUntil) {
        common(1, [B.x, B.y - B.h * 0.45], B.w * 1.1);
        this.damage(h, now, true, Math.round(bossMax(b.lv) * 0.04));
      }
      for (const m of this.minions) this.poof(m, now);
      const n = this.minions.length;
      this.minions = [];
      gold(GOLD[ev.kind]);
      h.happyUntil = now + 1400;
      say(tr("ev.pass", what, n), "#ffd23f");
    } else if (ev.kind === "test" || ev.kind === "build") {
      // A failure: the slime gets its breath back and calls a minion.
      const max = bossMax(b.lv), heal = Math.round(max * 0.03);
      if (now >= b.deadUntil) {
        b.hp = Math.min(max, b.hp + heal);
        this.pops.push({ x: B.x - 6, y: B.y - B.h * 0.95, n: `+${short(heal)}`, kind: "heal", t: now });
        this.spawnMinion(now);
      }
      say(tr("ev.fail", what), "#ff8a7a");
    } else if (ev.kind === "commit") {
      common(0, [h.x, h.y - D * 0.5], D * 1.1);
      common(1, [h.x, h.y - D * 0.45], D * 0.9, now + STEP);
      gold(GOLD.commit);
      h.happyUntil = now + 1400;
      say(tr("ev.commit"), "#ffd23f");
    } else if (ev.kind === "push") {
      // Fireworks over the island.
      for (let i = 0; i < 4; i++) common(1, [W.w * (0.3 + Math.random() * 0.45), W.h * (0.12 + Math.random() * 0.2)], D * (0.9 + Math.random() * 0.5), now + i * 2 * STEP);
      gold(GOLD.push);
      h.happyUntil = now + 1400;
      say(tr("ev.push"), "#7fd4ff");
    } else if (ev.kind === "error" && fighting && now >= b.deadUntil) {
      // A failed command: the boss lashes out at whoever ran it.
      pop("error", "err");
      if (!b.atk) { b.atk = { addr: h.addr, t0: now, hit: false }; b.face = h.x < B.x ? -1 : 1; b.hurtUntil = 0; }
    }
  }

  spawnMinion(now) {
    const used = new Set(this.minions.map((m) => m.slot));
    const slot = MINIONS.findIndex((_, i) => !used.has(i));
    if (slot < 0 || !HD.boss) return;
    const m = { id: ++this.fxN, slot, t: now };
    this.minions.push(m);
    this.poof(m, now);
  }

  minionAt(m) { const o = MINIONS[m.slot]; return [W.boss.x + o[0], W.boss.y + o[1]]; }

  // A puff of smoke where a minion appears or goes.
  poof(m, now) {
    if (!FX.heroes?.includes("common")) return;
    const at = this.minionAt(m), D = box("rin", W.hero ?? 0.78).w;
    this.addFx({ hid: "common", left: false, row: 2, from: at, to: at, size: D * 0.75, ay: 0.7, t0: now, dur: 4 * STEP });
  }

  // h.dmg: a helper's share of a hero's blow; fixed: an exact amount (an event's strike).
  damage(h, now, skill = false, fixed = 0) {
    const b = this.boss;
    if (now < b.deadUntil) return;
    const dmg = fixed || Math.max(1, Math.round((9 + Math.floor(Math.random() * 14)) * (skill ? 3 : 1) * (h.dmg ?? 1)));
    const crit = skill || Math.random() < 0.12;
    let hit = crit && !skill ? dmg * 2 : dmg;
    const brewed = this.potion && !fixed;
    if (brewed) { hit *= 3; this.potion = false; }
    b.hp -= hit;
    if (!isDemo(h.addr)) { const id = heroOf(h.addr).id; this.rec.dmg[id] = (this.rec.dmg[id] ?? 0) + hit; }
    // Every blow knocks it back a hair; only a big one (and not in the middle of its own attack,
    // nor twice in a row) makes it reel. It keeps facing whoever it is fighting.
    b.hitAt = now; b.hitDir = h.x < W.boss.x ? 1 : -1;
    if (crit && !b.atk && now - (b.hurtAt ?? 0) > 1200) { b.hurtUntil = now + 3 * BOSS_DUR.hurt; b.hurtAt = now; }
    // Numbers close together climb over each other instead of piling up.
    const recent = this.pops.filter((p) => !p.kind && now - p.t < 450).length;
    this.pops.push({ x: W.boss.x - 11 + Math.random() * 22, y: W.boss.y - W.boss.h * 0.9 - (recent % 4) * 4, n: brewed ? `${hit} ⚗` : skill ? `${dmg}!!` : crit ? `${dmg * 2}!` : `${dmg}`, crit: crit || brewed, t: now });
    if (b.hp <= 0) {
      b.deadUntil = now + 5000;
      b.hurtUntil = b.deadUntil; b.hurtAt = now; b.atk = null;  // reels, and keeps the knock-out face
      b.slain = b.lv;
      if (!demoOn()) { this.rec.kills += 1; this.rec.best = Math.max(this.rec.best, b.lv); this.recAt = 0; }
      b.lv += 1;
      if (!demoOn()) localStorage.setItem("bossLv", String(b.lv));
      for (const x of this.heroes.values()) if (x.status === "working") x.happyUntil = now + 2600;
    }
  }

  tickBoss(now) {
    const b = this.boss, B = W.boss;
    const fighters = [...this.heroes.values()].filter((h) => h.status === "working" && !h.seg);
    const fighting = fighters.length > 0;
    const max = bossMax(b.lv);
    if (b.deadUntil && now >= b.deadUntil) { b.deadUntil = 0; b.hp = max; }
    if (!fighting && b.hp < max && !b.deadUntil) b.hp = Math.min(max, b.hp + max * 0.0007);
    // Its minions keep it going: a little of its health back every tick while any are about.
    if (this.minions?.length && b.hp < max && !b.deadUntil) b.hp = Math.min(max, b.hp + max * 0.00012 * this.minions.length);
    // It fights back: between blows it sways and watches; every few seconds it turns to one fighter
    // (most often the nearest) and slams at it, the blow landing on the slam's third frame.
    if (fighting && !(now < b.deadUntil)) {
      if (!b.atk && !b.nextAtk) b.nextAtk = now + 1200 + Math.random() * 1500;
      if (!b.atk && now >= b.nextAtk) {
        const near = [...fighters].sort((p, q) => dist([p.x, p.y], [B.x, B.y]) - dist([q.x, q.y], [B.x, B.y]));
        const tgt = Math.random() < 0.65 ? near[0] : near[Math.floor(Math.random() * near.length)];
        b.atk = { addr: tgt.addr, t0: now, hit: false };
        b.face = tgt.x < B.x ? -1 : 1;
        b.hurtUntil = 0;
      }
      if (b.atk) {
        const f = Math.floor((now - b.atk.t0) / BOSS_DUR.attack);
        if (f >= 2 && !b.atk.hit) { b.atk.hit = true; this.bossHits(b.atk.addr, now); }
        if (f >= 4) { b.atk = null; b.nextAtk = now + 2000 + Math.random() * 2200; b.atkEnd = now; }
      }
    } else { b.atk = null; b.nextAtk = 0; }
    // Long after its last attack, it faces where most of the fighters stand.
    if (fighting && !b.atk && now - (b.atkEnd ?? 0) > 3000) {
      let side = 0;
      for (const h of fighters) side += h.x < B.x ? -1 : 1;
      const face = side < 0 ? -1 : 1;
      if (face !== b.face) { b.face = face; b.f = -2; }
    }
    const row = b.atk ? "attack" : b.hurtUntil > now ? "hurt" : "idle";
    // The last hurt frame is a knock-out face: kept for the victory.
    const q = stepOf(now), d = Math.max(BOSS_DUR[row], STEP);
    const f = row === "attack" ? Math.min(3, Math.floor((now - b.atk.t0) / BOSS_DUR.attack))
      : row === "hurt" ? Math.min(2, Math.floor((now - b.hurtAt) / BOSS_DUR.hurt)) : Math.floor(q / d) % 4;
    const knocked = now - (b.hitAt ?? 0) < STEP;
    // Getting its health back: resting out of a fight, or kept going by its minions.
    const healing = b.hp < max && !b.deadUntil && (!fighting || this.minions?.length > 0);
    if (row === b.row && f === b.f && knocked === b.knocked && fighting === b.fighting && healing === b.healing) return false;
    b.row = row; b.f = f; b.fighting = fighting; b.knocked = knocked; b.healing = healing;
    return true;
  }

  // The camera: k (screen px per art px), where the stage sits (sx, sy), hero scale.
  frame() {
    const { width, height } = this.size;
    const fit = Math.min(width / W.w, height / W.h);
    const cover = Math.max(width / W.w, height / W.h) / fit;
    const cam = this.cam ?? { z: Math.min(2.2, Math.max(cover, 1.5)), cx: W.w * 0.55, cy: W.h * 0.58 };
    const z = Math.max(1, Math.min(4, cam.z));
    const k = fit * z;
    const clamp = (c, view, size) => (size * k <= view ? size / 2 : Math.max(view / 2 / k, Math.min(size - view / 2 / k, c)));
    const cx = clamp(cam.cx, width, W.w), cy = clamp(cam.cy, height, W.h);
    // snap: the zoom just changed, so everything jumps with the map instead of sliding there.
    return { k, z, fit, cx, cy, sx: width / 2 - cx * k, sy: height / 2 - cy * k, ox: 0, oy: 0, hs: k * (W.hero ?? 0.78), snap: Date.now() - this.zoomAt < 450 || !Q().smooth };
  }

  setCam(cam, cx) {
    if (!this.cam || Math.abs((cam.z ?? 1) - this.cam.z) > 1e-6) this.zoomAt = Date.now();
    this.cam = cam;
    const fr = this.frame();
    this.cam = { z: fr.z, cx: fr.cx, cy: fr.cy };
    localStorage.setItem(`cam-${W.ver}`, JSON.stringify(this.cam));
    cx?.notify();
  }

  // Zoom by `factor`, keeping the art point under (px, py) (viewport px) in place.
  zoomBy(factor, px, py, cx) {
    const fr = this.frame();
    const ax = (px - fr.sx) / fr.k, ay = (py - fr.sy) / fr.k;
    const z = Math.max(1, Math.min(4, fr.z * factor));
    const k = fr.fit * z;
    this.zoomAt = Date.now();
    this.setCam({ z, cx: ax - (px - this.size.width / 2) / k, cy: ay - (py - this.size.height / 2) / k }, cx);
  }

  heroEl(t, a, h, now, fr) {
    const { k, ox, oy, hs } = fr;
    const hero = heroOf(a.address);
    // Walking: aim at the segment's end and let the transition carry it there; right
    // after a zoom, stand where it is now and walk on once the zoom settles.
    const { X: X0, Y, dur } = aim(h, now, fr.snap);
    // Struck by the boss: staggered back a little for a step.
    const X = X0 + (h.kickUntil > now && !h.plan ? (h.kickDir ?? 0) * 1.6 : 0);
    const left = h.face < 0;
    const bx = box(hero.id, hs), cw = bx.w, ch = bx.h;
    const name = a.space_name || a.address;
    const dr = isDemo(a.address) ? {} : dressOf(hero.id);  // the shop's dye and title
    const tag = h_flex().gap(3).items_center().px(4).h(14).rounded(3).bg(alpha(t.chrome, "e0")).border_1()
      .border_color(a.status === "blocked" ? t.blocked : a.focused ? t.accent : "#00000000")
      .child(div().size(5).rounded(3).bg(t[a.status] ?? t.dim))
      .child(div().text_size(9.5).text_color(DYES[dr.dye] ?? (a.focused ? t.accent : t.foreground)).child(name.length > 16 ? `${name.slice(0, 15)}…` : name))
      .when(a.status === "done", (el) => el.child(div().text_size(9.5).text_color(t.done).child("✔")));
    return div().id(`hero-${a.address}`).absolute().w(cw).h(ch)
      .left(ox + X * k - cw / 2).top(oy + Y * k - bx.foot)
      .transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" })
      .cursor_pointer()
      .tooltip(tr("hero.tip", name, hero.name, hero.cls, a.status === "blocked"))
      .on_click(() => (isDemo(a.address) ? null : a.status === "blocked" ? talk(a) : run("pane.focus", { pane: a.pane })))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); nextHero(a.address); })
      .child(div().absolute().left(cw * 0.25).top(bx.foot - 2 * hs).w(cw * 0.5).h(4 * hs).rounded(999).bg("#00000040"))
      // The skill row's third frame has the burst drawn over the hero (Lumi vanishes in her own
      // cloud). With the burst now on the boss as an effect, the hero holds its cast pose instead.
      .child(div().absolute().left(0).top(0).child(sprite(hero.id, h.row,
        h.row === "skill" && h.f === 2 && FX.heroes?.includes(hero.id) ? 1 : Math.max(0, h.f), hs, left)))
      .child(div().absolute().left(-60).w(cw + 120).top(-6).flex().justify_center().child(tag))
      .when(Boolean(dr.title), (el) => el.child(div().absolute().left(-60).w(cw + 120).top(-18).flex().justify_center()
        .child(div().px(3).rounded(2).bg("#00000088").text_size(8.5).font_semibold().text_color(DYES[dr.dye] ?? "#e8d9a8").child(tr(`title.${dr.title}`)))))
      .when(a.status === "blocked" && !h.seg, (el) => el.child(div().absolute().left(cw / 2 - 8).w(16).h(18).rounded(4)
        .bg(t.blocked).border_2().border_color(t.chrome).flex().items_center().justify_center()
        .text_size(12).font_black().text_color(t.chrome).child("!")
        .when(Q().smooth, (b) => b.loop("top", { from: -30, to: -25, period: 600 }))
        .when(!Q().smooth, (b) => b.top((h.f ?? 0) % 2 ? -25 : -30))));
  }

  // Where every helper stands (world units), so a crowd stays readable: each owner's helpers take
  // slots of a formation behind it (the side it doesn't face), the first free one: clear of every
  // hero, the boss and the helpers already placed. More than MAX_SHOWN per owner: the last slot is
  // a "+N" badge. A walking owner's helpers aim at its destination and walk there with it.
  placeHelpers(now) {
    const hr = W.hero ?? 0.78;
    const out = [];
    const taken = [];  // [x, y, r]
    for (const [, h] of this.heroes) {
      const [X, Y] = h.seg ? [h.seg.x1, h.seg.y1] : [h.x, h.y];
      taken.push([X, Y, box("rin", hr).w * 0.3]);
    }
    // The boss's body, a little bigger than its box: nobody stands on (or in front of) the slime.
    taken.push([W.boss.x, W.boss.y - W.boss.h * 0.2, W.boss.w * 0.85]);
    // Room around a spot. Standing just behind (above) a figure hides you behind its body and head,
    // so the space above a figure counts as closer than the space below it.
    const free = (x, y, r) => Math.min(...taken.map(([a, b, q]) => Math.hypot((x - a), (y - b) * (y < b ? 0.8 : 1.6)) - q - r));
    for (const [owner, kids] of party().helpers) {
      const p = this.heroes.get(owner);
      if (!p) continue;
      const [X, Y] = p.seg ? [p.seg.x1, p.seg.y1] : [p.x, p.y];
      // In a fight, behind is away from the boss; elsewhere, the side it came from.
      const back = p.status === "working" ? (X < W.boss.x ? -1 : 1) : p.back || -(p.face || 1);
      // Each helper takes the first slot on the ground with room. One that finds none, and the rest
      // after it (or past MAX_SHOWN), become a "+N" badge in the roomiest spot left: no pile-ups.
      const slot = (who, need) => {
        const w = box(who ?? "rin", hr * 0.7).w, r = w * 0.2, s = w * 0.5;
        let best = null;
        for (const [bx, by] of SLOTS) {
          const x = X + back * bx * s, y = Y + by * s * 0.6;
          if (!onGround(x, y)) continue;
          const c = free(x, y, need ? r : r * 0.4);
          if (c >= 0) return { x, y, r, room: true };
          if (!best || c > best.c) best = { x, y, r, c };
        }
        return best ?? { x: X + back * s * 0.6, y: Y + s * 0.3, r };
      };
      let i = 0;
      for (; i < kids.length; i++) {
        if (i >= MAX_SHOWN - 1 && kids.length > MAX_SHOWN) break;
        const at = slot(kids[i].who.id, true);
        if (!at.room) break;
        taken.push([at.x, at.y, at.r]);
        out.push({ kid: kids[i], owner: p, ownerAddr: owner, x: at.x, y: at.y });
      }
      if (i < kids.length) {
        const at = slot(null, false);
        taken.push([at.x, at.y, at.r * 0.5]);
        out.push({ more: kids.length - i, owner: p, ownerAddr: owner, x: at.x, y: at.y });
      }
    }
    return out;
  }

  // Heroes, helpers and the boss, drawn back to front by where their feet are.
  figures(t, ordered, now, fr) {
    const items = [
      ...ordered.map(([a, h]) => ({ y: h.pos(now)[1], el: () => this.heroEl(t, a, h, now, fr) })),
      // "+N" badges go on top of everything: they are labels, not figures.
      ...(this.placed ?? []).filter((it) => it.F).map((it) => ({ y: it.more ? Infinity : at(it.F, now)[1], el: () => [this.helperEl(t, it, fr, now)] })),
      { y: W.boss.y, el: () => this.bossEl(t, now, fr) },
      ...this.minions.map((m) => ({ y: this.minionAt(m)[1], el: () => this.minionEl(m, now, fr) })),
    ].sort((a, b) => a.y - b.y);
    return items.flatMap((it) => { const e = it.el(); return Array.isArray(e) ? e : [e]; });
  }

  // A little slime: the boss's own sheet at a third of its size, bobbing, facing the heroes.
  minionEl(m, now, fr) {
    const { k, ox, oy } = fr, B = W.boss, H = HD.boss;
    const [x, y] = this.minionAt(m);
    const bw = (B.h * 0.36 * k * H.cell) / H.fig;
    const f = Math.floor(stepOf(now) / BOSS_DUR.idle) % 4;
    const face = x < B.x ? -1 : 1;
    return div().id(`minion-${m.id}`).absolute().left(ox + x * k - bw / 2).top(oy + y * k - (bw * H.base) / H.cell).w(bw).h(bw)
      .tooltip(tr("minion.tip"))
      .child(div().absolute().left(0).w(bw).h(bw).overflow_hidden().when(Q().smooth, (e) => e.loop("top", { from: 0, to: -1.5 * k, period: 520 + (m.id % 3) * 90 })).when(!Q().smooth, (e) => e.top(f % 2 ? -1.5 * k : 0))
        .child(image(`${ART}/hd/slime-king-${face === BOSS_NATIVE ? "" : "l-"}${HD.ver}.png`).absolute().left(-f * bw).top(0).w(bw * 4).h(bw * 3)));
  }

  helperEl(t, item, fr, now) {
    const { k, ox, oy, hs } = fr;
    const F = item.F;
    const s = hs * 0.7;
    // Like a hero: aim at the end of the step it is walking, and arrive when it does.
    const { X, Y, dur } = aim(F, now, fr.snap);
    const motion = (el) => el.transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" });
    if (item.more) {
      return motion(div().id(`kid-more-${item.ownerAddr}`).absolute().left(ox + X * k - 12).top(oy + Y * k - 14)
        .h(16).px(5).rounded(8).bg(alpha(t.chrome, "e0")).border_1().border_color(t.border).flex().items_center()
        .text_size(10).font_semibold().text_color(t.foreground).tooltip(tr("more.tip", item.more))
        .child(`+${item.more}`));
    }
    const { t: kid, status, who, label } = item.kid;
    const kb = box(who.id, s), cw = kb.w;
    // Standing, helpers face where their owner faces (and the boss, in a fight).
    return motion(div().id(`kid-${kid.address}`).absolute().left(ox + X * k - cw / 2).top(oy + Y * k - kb.foot))
      .cursor_pointer().tooltip(`${label} · ${who.name} (${who.cls})`)
      .on_click(() => openHelper(kid, run, who.id))
      .child(sprite(who.id, F.row || "idle", Math.max(0, F.f), s, F.face < 0));
  }

  bossEl(t, now, fr) {
    const { k, ox, oy } = fr;
    const b = this.boss, B = W.boss;
    // HD boss: square cells; B.h is its figure height in art px.
    const bw = HD.boss ? (B.h * k * HD.boss.cell) / HD.boss.fig : B.w * k, bh = HD.boss ? bw : B.h * k;
    const dead = now < b.deadUntil;
    // A blow knocks it back a hair for one step.
    const knock = b.knocked && !dead ? (b.hitDir ?? 0) * 1.2 * k : 0;
    const left = ox + B.x * k - bw / 2 + knock, top = oy + B.y * k - (HD.boss ? (bh * HD.boss.base) / HD.boss.cell : bh);
    const els = [];
    els.push(div().id("boss").absolute().left(left).top(dead ? top + 12 * k : top).w(bw).h(bh).overflow_hidden()
      .opacity(dead ? 0 : 1).transition("opacity", fr.snap ? 0 : 900)
      .transition("top", dead && !fr.snap ? 900 : 0)
      .tooltip(`Slime King Lv ${b.lv} · HP ${short(b.hp)}/${short(bossMax(b.lv))}`)
      .child(HD.boss
        ? image(`${ART}/hd/slime-king-${b.face === BOSS_NATIVE ? "" : "l-"}${HD.ver}.png`).absolute().left(-Math.max(0, b.f) * bw).top(-BOSS_ROW[b.row] * bw).w(bw * 4).h(bw * 3)
        : image(`${ART}/slime-king-${W.ver}.png`).absolute().left(-Math.max(0, b.f) * bw).top(-BOSS_ROW[b.row] * bh).w(bw * 4).h(bh * 3)));
    // Healing: green "+" marks drifting up off the slime (each on its own beat), drawn by the
    // engine's own loops, so they cost no redraws.
    if (b.healing && !dead) {
      const MARKS = [[-0.34, 0.5, 1500, 9], [0.32, 0.65, 1800, 7.5], [-0.04, 0.9, 1300, 8], [0.46, 0.35, 2100, 6.5], [-0.48, 0.8, 1700, 6.5]];
      MARKS.forEach(([dx, up, period, size], i) => {
        const x = ox + (B.x + dx * B.w) * k, y = oy + (B.y - B.h * up) * k;
        els.push(div().id(`heal-${i}`).absolute().left(x - size * k * 0.3).text_size(size * k).font_black().text_color(i % 2 ? "#a8ffb8" : "#5dff86")
          .when(Q().smooth, (m) => m.loop("top", { from: y - size * k * 0.6, to: y - size * k * 0.6 - 12 * k, period }).loop("opacity", { from: 1, to: 0, period }))
          // Stepped: where its loop would be at this beat (the boss's idle frames redraw it).
          .when(!Q().smooth, (m) => { const u = ((stepOf(now) + i * 300) % period) / period; return m.top(y - size * k * 0.6 - 12 * k * u).opacity(1 - u); })
          .child("+"));
      });
    }
    const max = bossMax(b.lv);
    if (b.fighting || b.hp < max) {
      const w = Math.max(70, B.h * 1.1 * k);
      const ftop = HD.boss ? top + bh * (1 - (HD.boss.fig + 8) / HD.boss.cell) : top;
      els.push(v_flex().absolute().left(ox + B.x * k - w / 2).top(ftop - 20 - bh * 0.16).w(w).gap(1).items_center()
        .child(div().whitespace_nowrap().text_size(9).text_color("#ffd8d0").child(`Slime King Lv ${b.lv} · ${short(b.hp)}/${short(max)}`))
        .child(div().relative().w_full().h(6).rounded(2).bg("#2a0d0d").border_1().border_color("#000000")
          .child(div().absolute().left(0).top(0).h_full().rounded(2).bg("#e0443e").w(Math.max(0, (b.hp / max) * (w - 2))).transition("width", fr.snap ? 0 : 250))));
    }
    for (const p of this.pops) {
      // Drawn where it starts; the next redraw sends it up and out natively, over what is left of its 1.1 s.
      // Stepped: placed by its age each beat. Smooth: drawn where it starts, then sent up and out natively.
      const left = Math.max(0, 1100 - (now - p.t)), go = p.drawn && !fr.snap, age = fr.snap ? (now - p.t) / 1100 : go ? 1 : 0;
      if (p.drawn) p.aimed = true;
      p.drawn = true;
      // The boss's damage in white (gold for a crit); what it does to a hero in red, a dodge in grey.
      const color = { ouch: "#ff6b6b", miss: "#c8d0e0", gold: "#ffd23f", heal: "#7dff9a", err: "#ff8a7a" }[p.kind] ?? (p.crit ? "#ffd23f" : "#fff6de");
      els.push(div().id(`pop-${p.t}-${p.n}-${Math.round(p.x * 10)}`).absolute().left(ox + p.x * k - 12).top(oy + (p.y - age * 10) * k).opacity(fr.snap ? 1 - age * age : go ? 0 : 1)
        .transition("top", { duration: go ? left : 0, easing: "ease-out" }).transition("opacity", { duration: go ? left : 0, easing: "ease-in" })
        .text_size(p.crit ? 15 : p.kind ? 10 : 12).font_black().text_color(color).child(p.kind ? p.n : `-${p.n}`));
    }
    return els;
  }

  // The attack effects, over everything on the island. Frames step with the island's clock; a flying
  // one aims a short linear slide ahead each redraw (like walkers), from where it set off.
  effects(now, fr) {
    const { k } = fr;
    return this.fx.filter((e) => now < e.t0 + e.dur).map((e) => {
      const n = Math.max(1, Math.floor(e.dur / STEP));
      const step = Math.max(0, Math.floor((now - e.t0) / STEP));
      // A flying one: its launch frame, then its flight frames over and over (not back to the launch).
      const f = e.loop ? (step < 1 ? 0 : 1 + ((step - 1) % 3)) : Math.max(0, Math.min(3, Math.floor((step * 4) / n)));
      const lift = e.loop ? STEP : 0;  // a shot's launch beat, on the bow
      const u = (t) => Math.max(0, Math.min(1, (t - e.t0 - lift) / Math.max(1, e.dur - lift)));
      const posAt = (t) => { const v = u(t); return [e.from[0] + (e.to[0] - e.from[0]) * v, e.from[1] + (e.to[1] - e.from[1]) * v - (e.arc ?? 0) * 4 * v * (1 - v)]; };
      const moving = e.to[0] !== e.from[0] || e.to[1] !== e.from[1];
      // The last step of a burst fades out instead of vanishing.
      const fading = !e.loop && now >= e.t0 + e.dur - STEP;
      let X, Y, dur = 0;
      if (!moving || fr.snap || !e.drawn) [X, Y] = posAt(now);
      else { const tt = Math.min(now + LOOK, e.t0 + e.dur); [X, Y] = posAt(tt); dur = Math.max(0, tt - now); }
      e.drawn = true;
      // (ax, ay): the point of the cell that sits on the effect's spot (a shot's head, a ring's middle).
      const d = e.size * k, ax = e.left ? 1 - (e.ax ?? 0.5) : (e.ax ?? 0.5), ay = e.ay ?? 0.5;
      return div().id(`fx-${e.id}`).absolute().left(X * k - d * ax).top(Y * k - d * ay).w(d).h(d).overflow_hidden()
        .transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" })
        .opacity(fading ? 0 : 1).transition("opacity", { duration: fading && !fr.snap ? STEP : 0, easing: "ease-out" })
        .child(image(`${ART}/hd/fx-${e.hid}${e.left ? "-l" : ""}-${FX.ver}.png`)
          .absolute().left(-f * d).top(-e.row * d).w(d * 4).h(d * 3));
    });
  }

  // Sky above the island's horizon and sea below it, tiled over the whole panel and
  // aligned with the stage, so the world fills any panel shape at any zoom.
  backdrop(fr) {
    const I = HD.island;
    if (!W.drawn || !I?.sky) return [];
    const { width, height } = this.size;
    const s = (W.w / I.w) * fr.k;
    const hy = fr.sy + I.horizon * W.h * fr.k;
    const out = [];
    const tiles = (name, [tw0, th0], down) => {
      const tw = tw0 * s, th = th0 * s;
      if (tw < 8 || th < 8) return;
      const x0 = fr.sx - Math.ceil(fr.sx / tw) * tw;
      const img = `${ART}/hd/${I[`${name}File`] ?? `${name}-${HD.ver}.png`}`;
      for (let y = down ? hy : hy - th; down ? y < height : y > -th; y += down ? th : -th)
        for (let x = x0; x < width; x += tw)
          out.push(image(img).absolute().left(Math.floor(x)).top(Math.floor(y)).w(Math.ceil(tw) + 1).h(Math.ceil(th) + 1));
    };
    tiles("sky", I.sky, false);
    tiles("ocean", I.ocean, true);
    // A soft horizon: the sky's last clouds and the sea's first waves fade into one colour at the line.
    if (I.skyBase && I.oceanBase) {
      const mix = blend(I.skyBase, I.oceanBase), band = Math.max(12, 0.05 * W.h * fr.k);
      const layer = (top, from, to) => div().absolute().left(0).top(Math.floor(top)).w(width).h(Math.ceil(band))
        .child(globalThis.window.paint_path(RECT(), Background.linear_gradient(180, from, to))  // gpui's window, not herdr's
         .absolute().top(0).left(0).size_full());
      out.push(layer(hy - band, `${I.skyBase}00`, mix));
      out.push(div().absolute().left(0).top(Math.floor(hy) - 1).w(width).h(3).bg(mix));
      out.push(layer(hy + 1, mix, `${I.oceanBase}00`));
    }
    return out;
  }

  victory(now) {
    const b = this.boss;
    if (now >= b.deadUntil) return [];
    const els = [];
    {
      els.push(v_flex().absolute().left(0).top(0).size_full().items_center().justify_center().gap(4)
        .child(div().font_semibold().text_size(26).text_color("#ffd23f").when(Q().smooth, (v) => v.loop("opacity", { from: 0.7, to: 1, period: 450 })).child("VICTORY!"))
        .child(div().px(8).py(2).rounded(4).bg("#000000aa").text_size(11).text_color("#fff6de").child(tr("victory.sub", b.slain))));
    }
    return els;
  }

  render(t) {
    const now = Date.now();
    const zoom = Number(settings()?.zoom ?? 1) || 1;
    const fr = this.frame();
    const { k, sx, sy } = fr;
    const list = liveAgents().filter((a) => this.heroes.has(a.address));
    const drawn = Boolean(W.drawn);
    const hour = new Date().getHours();
    const night = hour >= 19 || hour < 5, dusk = hour === 18 || hour === 5 || hour === 6;
    const ordered = list.map((a) => [a, this.heroes.get(a.address)]).sort((p, q) => p[1].pos(now)[1] - q[1].pos(now)[1]);
    const count = (s) => list.filter((a) => a.status === s).length;
    // Everything on the island sits on one stage; panning only moves the stage.
    const stage = div().id("stage").absolute().left(sx).top(sy).w(W.w * k).h(W.h * k)
      .child(drawn
        ? image(`${ART}/hd/island-${HD.ver}.png`).absolute().left(0).top(0).size_full()
        : image(`${ART}/island-${W.ver}.png`).absolute().left(0).top(0).size_full())
      .when(!drawn, (el) => el
        .child(div().absolute().left((W.fire[0] - 2) * k).top((W.fire[1] - 7) * k).text_size(7 * k).text_color("#ff9a3d")
          .frames(["▲", "♦", "▲", "♠"], 180).child("▲"))
        .child(div().absolute().left((W.smoke[0] - 1) * k).text_size(4 * k).text_color("#c8c8d0")
          .loop("top", { from: W.smoke[1] * k, to: (W.smoke[1] - 10) * k, period: 2200 }).loop("opacity", { from: 0.8, to: 0, period: 2200 }).child("●")))
      // The shop's buildings, under the heroes: a soft glow on hover, click to go in.
      .when(drawn, (el) => el.children(PLACES.map((p) => {
        const [nx, ny] = W.nodes[p.node], [l, tp, r, b] = p.box;
        return div().id(`place-${p.id}`).absolute().left((nx + l) * k).top((ny + tp) * k).w((r - l) * k).h((b - tp) * k)
          .rounded(6 * k).cursor_pointer().border_1().border_color("#00000000")
          .hover((s) => s.bg("#ffd23f1c").border_color("#ffd23faa"))
          .tooltip(tr(`place.${p.id}`))
          .on_click((_e, cx) => { if (this.dragged) return; cx.stop_propagation(); openShop(p.tab); });
      })))
      .children(this.figures(t, ordered, now, fr))
      .when(!drawn, (el) => el.child(image(`${ART}/island-fg-${W.ver}.png`).absolute().left(0).top(0).size_full()))
      .children(this.effects(now, fr));
    const camBtn = (id, label, tip, act) => div().id(id).h(22).min_w(22).px(5).rounded(4).flex().items_center().justify_center()
      .bg(alpha(t.chrome, "e0")).border_1().border_color(t.border).text_size(11).text_color(t.foreground).cursor_pointer()
      .hover((s) => s.border_color(t.accent).text_color(t.accent)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(label);
    const { width: vw, height: vh } = this.size;
    return div().id("island").relative().size_full().overflow_hidden().bg(drawn ? "#14123a" : t.raised)
      .on_size_change((size, cx) => { this.size = { width: size.width / zoom, height: size.height / zoom }; cx.notify(); })
      .on_scroll_wheel((e, cx) => {
        const dy = e.delta?.y ?? 0;
        if (!dy) return;
        const p = e.local_position ?? { x: vw / 2, y: vh / 2 };
        this.zoomBy(Math.exp(dy * 0.004), p.x, p.y, cx);
      })
      .on_pinch((e, cx) => { const p = e.local_position ?? { x: vw / 2, y: vh / 2 }; this.zoomBy(1 + e.delta, p.x, p.y, cx); })
      .on_mouse_down("left", (e) => { this.drag = { x: e.position.x, y: e.position.y, cx: fr.cx, cy: fr.cy }; this.dragged = false; })
      .on_mouse_up("left", () => { this.drag = null; })
      .on_mouse_move((e, cx) => {
        if (!this.drag || e.pressed_button !== "left") { this.drag = null; return; }
        const d = this.drag;
        if (Math.abs(e.position.x - d.x) + Math.abs(e.position.y - d.y) > 4) this.dragged = true;
        this.setCam({ z: fr.z, cx: d.cx - (e.position.x - d.x) / fr.k, cy: d.cy - (e.position.y - d.y) / fr.k }, cx);
      })
      .children(this.backdrop(fr))
      .child(stage)
      .children(this.victory(now))
      .when(!drawn && (night || dusk), (el) => el.child(div().absolute().left(0).top(0).size_full().bg(night ? "#0a0f3a66" : "#5a3a8a33")))
      .child(h_flex().absolute().right(8).bottom(8).gap(4)
        .child(camBtn("cam-lang", lang().toUpperCase(), tr("lang.tip"), () => setLang(lang() === "en" ? "id" : "en")))
        .child(camBtn("cam-perf", tr(`perf.${perf()}`), tr("perf.tip", tr(`perf.${PERF_NEXT[perf()]}`)), (cx) => {
          const m = PERF_NEXT[perf()];
          localStorage.setItem("perf", m); setShared("herdventure.perf", m);
          if (!PERF_MODES[m].max) this.fx = [];
          cx.notify();
        }))
        .child(camBtn("cam-out", "−", tr("cam.out"), (cx) => this.zoomBy(1 / 1.25, vw / 2, vh / 2, cx)))
        .child(div().h(22).px(6).rounded(4).flex().items_center().bg(alpha(t.chrome, "e0")).border_1().border_color(t.border).text_size(10.5).text_color(t.muted).child(`${Math.round(fr.z * 100)}%`))
        .child(camBtn("cam-in", "+", tr("cam.in"), (cx) => this.zoomBy(1.25, vw / 2, vh / 2, cx)))
        .child(camBtn("cam-fit", "⤢", tr("cam.fit"), (cx) => this.setCam({ z: 1, cx: W.w / 2, cy: W.h / 2 }, cx)))
        .child(camBtn("cam-find", "◎", tr("cam.find"), (cx) => {
          const a = list.find((x) => x.status === "blocked") ?? list.find((x) => x.focused) ?? list[0];
          const h = a && this.heroes.get(a.address);
          if (h) this.setCam({ z: Math.max(fr.z, 2), cx: h.x, cy: h.y - 10 }, cx);
        })))
      .child(h_flex().absolute().left(8).top(8).px(8).py(3).gap(8).rounded(4).bg(alpha(t.chrome, "e0")).border_1().border_color(t.border)
        .items_center().text_size(10.5).text_color(t.foreground)
        .child(div().font_semibold().text_size(13).text_color(t.accent).child("Herdventure"))
        .child(div().text_color(t.muted).child(tr("heroes", list.length)))
        .when(count("working") > 0, (el) => el.child(div().text_color(t.working).child(`⚔ ${count("working")}`)))
        .when(count("blocked") > 0, (el) => el.child(div().text_color(t.blocked).child(`! ${count("blocked")}`)))
        .child(div().id("island-gold").text_color("#ffd23f").tooltip(tr("gold.tipShop")).cursor_pointer().hover((s) => s.text_color("#fff3a8")).on_click((_e, cx) => { cx.stop_propagation(); openShop(); }).child(`◆ ${short(demoOn() ? this.demoGold : guild().gold)}`))
        .child(div().text_color(t.muted).child(night ? "☾" : "☀")))
      .when(Boolean(this.banner), (el) => {
        const bn = this.banner, age = now - bn.t;
        return el.child(h_flex().absolute().left(0).top(40).w_full().justify_center()
          .child(div().px(10).py(4).rounded(5).bg("#000000c0").border_1().border_color(bn.color).text_size(11.5).font_semibold()
            .text_color(bn.color).opacity(bn.fading ? 0 : 1).transition("opacity", { duration: Q().smooth ? 600 : 0, easing: "ease-out" }).child(bn.text)));
      })
      .when(Boolean(this.err), (el) => el.child(div().absolute().left(8).bottom(8).p(6).bg("#000000cc").text_size(10).text_color("#ff8a7a").whitespace_normal().child(this.err)))
      .when(list.length === 0, (el) => el.child(div().absolute().left(0).top(0).size_full().flex().items_center().justify_center()
        .child(div().px(10).py(6).rounded(5).bg("#000000bb").text_size(12).text_color(t.foreground).child(tr("noAgents")))));
  }
}

function talk(a) {
  if (isDemo(a?.address)) return;
  openOverlay({ mod: "herdventure", kind: "dialog", width: 700, height: 430, frame: "none", props: { dialog: true, terminal: a.address } });
}

const RANK = { blocked: 4, working: 3, done: 2, idle: 1 };
const SAYS = {
  working: (h) => { const v = tr(`verb.${h.id}`); return `${v.startsWith("verb.") ? tr("verb.any") : v}…`; },
  blocked: () => tr("status.blocked"),
  done: () => tr("status.done"),
  idle: () => tr("status.idle"),
};

// The roster: every hero, animated, with what it is doing.
class Roster {
  constructor(cx) {
    this.sig = "";
    cx.timer.every(1000, (cx) => {
      try { if (window()?.visible === false) return; pollTasks(window()); } catch { /* keep going */ }
      const now = Date.now();
      const { heroes, helpers } = party();
      const sig = Math.floor(now / 60000) + heroes.map((a) => `${a.address}${a.status}${a.since}${a.focused ? 1 : 0}${heroOf(a.address).id}${a.space_name}`).join()
        + [...helpers.values()].flat().map((h) => `${h.t.address}${h.status}${h.who.id}${h.label}`).join()
        + (({ dress, stats, owned }) => JSON.stringify([dress, stats, owned.includes("fame")]))(guild());
      if (sig !== this.sig) { this.sig = sig; cx.notify(); }
    });
    cx.spawn(async () => {
      for (;;) {
        const c = await nextCommand();
        if (c === "demo") toggleDemo();
        if (c === "shop") openShop();
        if (c !== "talk") continue;
        const list = liveAgents();
        const a = list.find((x) => x.status === "blocked") ?? list.find((x) => x.focused) ?? list[0];
        if (a) talk(a);
      }
    });
  }

  render(t) {
    const now = Date.now();
    const { heroes, helpers } = party();
    const list = [...heroes].sort((x, y) => (RANK[y.status] ?? 0) - (RANK[x.status] ?? 0) || (x.space_name ?? "").localeCompare(y.space_name ?? ""));
    return v_flex().size_full().min_h(0).bg(t.chrome).text_color(t.foreground)
      .child(h_flex().h(30).px(10).flex_none().items_center().gap(8).border_b(1).border_color(t.border)
        .child(div().font_semibold().text_size(14).text_color(t.accent).child("Guild"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`${tr("heroes", list.length)}${helpers.size ? ` · ${tr("helpers", [...helpers.values()].flat().length)}` : ""}`))
        // The Hall of Fame, once bought: one small chip in the header (no height taken); the rest on
        // hover, and a click opens it in the shop.
        .when(owns("fame"), (el) => {
          const st = guild().stats;
          return el.child(div().id("fame-chip").flex_none().px(6).py(1).rounded(3).cursor_pointer().text_size(10.5).text_color("#ffd23f")
            .bg(t.surface).border_1().border_color("#ffd23f66").hover((s) => s.border_color("#ffd23f"))
            .tooltip(`${tr("fame.title")}\n${fame(st).map(([k, v]) => `${k}: ${v}`).join("\n")}`)
            .on_click((_e, cx) => { cx.stop_propagation(); openShop("guild"); })
            .child(st.bestLv ? `🏆 Lv ${st.bestLv} · ${st.kills}×` : `🏆 ${tr("fame.title")}`));
        }))
      .child(v_flex().id("roster").flex_1().min_h(0).p(6).gap(4).overflow_y_scrollbar()
        .children(list.flatMap((a) => [this.heroRow(t, a, now), ...(helpers.get(a.address) ?? []).map((kid) => this.kidRow(t, kid, now))]))
        .when(list.length === 0, (el) => el.child(div().p(10).text_size(11.5).text_color(t.dim).whitespace_normal()
          .child(tr("noAgents")))));
  }

  // A sub-agent under its hero: click peeks at it (or answers it, when it is an agent asking).
  kidRow(t, kid, now) {
    const row = rowOf(kid.status);
    const asking = kid.status === "blocked" && kid.agent;
    return h_flex().id(`rk-${kid.t.address}`).ml(22).gap(7).px(6).py(2).rounded(4).items_center().cursor_pointer()
      .bg(t.surface).border_1().border_color(asking ? t.blocked : t.border)
      .hover((s) => s.bg(t.hover).border_color(t.accent))
      .on_click(() => (asking ? talk(kid.agent) : openHelper(kid.t, run, kid.who.id)))
      .tooltip(tr("guild.peek"))
      .child(div().flex_none().text_size(11).text_color(t.dim).child("└"))
      .child(div().flex_none().rounded(3).bg(t.raised).child(sprite(kid.who.id, row, 0, 0.8)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(kid.label))
          .child(div().flex_none().text_size(10).text_color(t.dim).child(`${kid.who.name} · ${kid.who.cls}`)))
        .child(h_flex().gap(5).items_center().text_size(10)
          .child(div().size(5).rounded(3).bg(t[kid.status] ?? t.dim))
          .child(div().flex_none().text_color(t[kid.status] ?? t.dim).child(kid.agent ? (SAYS[kid.status]?.(kid.who) ?? kid.status) : kid.t.virtual === "task" ? tr("helper.task") : kid.t.virtual === "agent" ? tr("helper.agent") : tr("helper.live")))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(kid.t.virtual === "task" ? tr("helper.bg") : kid.t.virtual === "agent" ? "sub-agent" : kid.t.address))))
      .when(asking, (el) => el.child(button(`talk-${kid.t.address}`, tr("talk"), t, () => talk(kid.agent), true)));
  }

  heroRow(t, a, now) {
          const h = heroOf(a.address);
          const row = rowOf(a.status);
          const dr = isDemo(a.address) ? {} : dressOf(h.id);
          return h_flex().id(`r-${a.address}`).gap(8).px(6).py(3).rounded(4).items_center().cursor_pointer()
            .bg(a.focused ? t.selected : t.surface).border_1().border_color(a.status === "blocked" ? t.blocked : a.focused ? t.accent : t.border)
            .hover((s) => s.bg(t.hover).border_color(t.accent))
            .on_click(() => (isDemo(a.address) ? null : a.status === "blocked" ? talk(a) : run("pane.focus", { pane: a.pane })))
            .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); nextHero(a.address); })
            .tooltip(tr("guild.open"))
            .child(div().flex_none().rounded(3).bg(t.raised).child(sprite(h.id, row, 0, 1.1)))
            .child(v_flex().flex_1().min_w(0).gap(1)
              .child(h_flex().gap(5).items_center()
                .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(DYES[dr.dye] ?? (a.focused ? t.accent : t.foreground)).child(a.space_name || a.address))
                .when(Boolean(dr.title), (el) => el.child(div().flex_none().text_size(9.5).font_semibold().text_color(DYES[dr.dye] ?? "#e8d9a8").child(tr(`title.${dr.title}`))))
                .child(div().flex_none().text_size(10).text_color(t.dim).child(`${h.name} · ${h.cls}`)))
              .child(h_flex().gap(5).items_center().text_size(10.5)
                .child(div().size(6).rounded(3).bg(t[a.status] ?? t.dim))
                .child(div().flex_none().text_color(t[a.status] ?? t.dim).child(SAYS[a.status]?.(h) ?? a.status))
                .when(Boolean(sinceLabel(a)), (el) => el.child(div().flex_none().text_color(t.dim).child(`· ${sinceLabel(a).short}`)))
                .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(a.program?.name ?? ""))))
            .when(a.status === "blocked", (el) => el.child(button(`talk-${a.address}`, tr("talk"), t, () => talk(a), true)));
  }
}

function rowOf(status) {
  return { working: "work", blocked: "blocked", done: "happy" }[status] ?? "idle";
}

export default class Herdventure extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.dialog) this.part = new Dialogue(cx);
    else if (p.shop) this.part = new Shop(cx);
    else if (p.watch) this.part = new Watch(cx);
    else if (p.part === "roster") this.part = new Roster(cx);
    else this.part = new World(cx);
  }

  render() {
    return this.part.render(theme());
  }
}
