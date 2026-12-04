// The heroes of Herdventure and how one frame of their atlas is drawn.
// Each atlas is 4 frames x 7 rows of 32x38 art pixels (exported at 4x):
// idle, walk right, walk left, work, happy, blocked, sleep. `<id>-l` is the
// same atlas mirrored cell by cell, for heroes facing left.

import { div, image } from "gpui-kit";
import { tr } from "./i18n.js";
import { shared, setShared, agents, terminals, exec, openOverlay, appHome } from "herdr";
import W from "./art/world.js";
import HD from "./art/hd.js";

// Demo mode (palette "Herdventure: demo", or `herdr-app do herdventure.demo`): made-up heroes with
// plain names and a scripted fight, for screenshots and for trying the island without agents.
// Shared "herdventure.demo" holds when it started; nothing real is shown, clicked or saved while it is on.
export const demoOn = () => typeof shared("herdventure.demo") === "number";  // on: when it started; off: { off: when }
export const isDemo = (address) => typeof address === "string" && address.startsWith("demo:");
const DEMO = [
  ["demo:1", "api-server", "working", "rin", 23], ["demo:2", "web-app", "working", "yuki", 9],
  ["demo:3", "mobile", "working", "kael", 41], ["demo:4", "infra", "working", "bram", 4],
  ["demo:5", "docs", "blocked", "momo", 2], ["demo:6", "design", "done", "lumi", 6],
  ["demo:7", "landing", "idle", "zed", 3], ["demo:8", "auth", "working", "taro", 15],
];
const DEMO_HELPERS = [["demo:1", "task", "npm test -- --watch"], ["demo:3", "agent", "Explore codebase"], ["demo:2", "task", "vite build"], ["demo:8", "agent", "Review auth flow"]];
const DEMO_HERO = Object.fromEntries(DEMO.map(([a, , , h]) => [a, h]));
export function demoAgents(now = Date.now()) {
  return DEMO.map(([address, space_name, status, , min], i) => ({
    address, space_name, status, since: now - min * 60000 - (now % 60000), focused: i === 1,
    program: { name: "Claude Code" }, title: space_name, pane: null,
  }));
}
// What the views ask instead of agents(): the demo heroes while demo mode is on.
export const liveAgents = () => (demoOn() ? demoAgents() : agents());

export const ART = "mods/herdventure/art";
// The mod's helper scripts, for a shell, wherever Herdr keeps its folder.
export const TOOLS = `'${appHome().replace(/'/g, "'\\''")}/mods/herdventure/tools'`;
// A theme colour with an alpha suffix (only for #rrggbb).
export const alpha = (c, a) => (/^#[0-9a-f]{6}$/i.test(c ?? "") ? c + a : c);
export const CW = 32, CH = 38, FOOT = 36;
export const ROW = { idle: 0, walk_r: 1, walk_l: 2, work: 3, happy: 4, blocked: 5, sleep: 6 };
export const DUR = { idle: 480, walk_r: 150, walk_l: 150, work: 170, skill: 140, happy: 150, blocked: 260, sleep: 560 };

// Generated (HD) heroes: square cells (HD.cell px, feet at HD.base, figure HD.fig tall),
// rows idle, work, skill, happy, blocked, error in <id>, mirrored in <id>-l; walk right / left in <id>-walk.
const HD_ROW = { idle: [0], work: [1], skill: [2], happy: [3], blocked: [4], sleep: [5], walk_r: [0, "walk"], walk_l: [1, "walk"] };
const hd = (id) => HD.heroes.includes(id);
const FIG = 34; // an HD figure's height in art px at scale 1
const hdSide = (scale) => (FIG * scale * (HD.cell ?? 128)) / (HD.fig ?? 108);

// The screen box of one frame at `scale`: width, height, and the feet's distance from its top.
export function box(hero, scale) {
  if (hd(hero)) { const d = hdSide(scale); return { w: d, h: d, foot: (d * (HD.base ?? 124)) / (HD.cell ?? 128) }; }
  return { w: CW * scale, h: CH * scale, foot: FOOT * scale };
}

export const HEROES = [
  { id: "rin", name: "Rin", cls: "Swordmaster", fx: "#ffd23f" },
  { id: "kael", name: "Kael", cls: "Archmage", fx: "#7fd4ff" },
  { id: "momo", name: "Momo", cls: "Cleric", fx: "#fff3a8" },
  { id: "bram", name: "Bram", cls: "Blacksmith", fx: "#ff9a3d" },
  { id: "yuki", name: "Yuki", cls: "Ranger", fx: "#a8f07a" },
  { id: "zed", name: "Zed", cls: "Shadow", fx: "#d07aff" },
  { id: "lumi", name: "Lumi", cls: "Alchemist", fx: "#9cff8a" },
  { id: "taro", name: "Taro", cls: "Paladin", fx: "#ffe58a" },
];

// Sub-agents play these smaller companions, never one of the heroes above. Until their art is
// built (recipe.json), a sub-agent borrows a hero other than its parent's and its siblings'.
export const HELPERS = [
  { id: "pip", name: "Pip", cls: "Squire" },
  { id: "nori", name: "Nori", cls: "Apprentice" },
  { id: "bolt", name: "Bolt", cls: "Golem" },
  { id: "kit", name: "Kit", cls: "Fox Spirit" },
];

export function helperOf(address, parent, taken = new Set()) {
  // Companions with art first; when siblings have used them all, heroes other than the parent's.
  const art = HELPERS.filter((h) => hd(h.id) && !taken.has(h.id));
  if (art.length) return art[hash(address) % art.length];
  const pool = HEROES.filter((h) => h.id !== heroOf(parent).id);
  const free = pool.filter((h) => !taken.has(h.id));
  const list = free.length ? free : pool;
  return list[hash(address) % list.length];
}

// Heroes are agents nobody's agent started; every other live terminal started under one
// (a sub-agent, agent or not) is a companion of its topmost agent ancestor, in terminals() order.
export function party() {
  if (demoOn()) {
    const heroes = demoAgents(), helpers = new Map(), now = Date.now();
    for (const [owner, kind, label] of DEMO_HELPERS) {
      const address = `${owner}:${kind}`, used = new Set((helpers.get(owner) ?? []).map((k) => k.who.id));
      const kids = helpers.get(owner) ?? [];
      kids.push({ t: { address, virtual: kind, terminal: owner, task: null }, agent: null, status: "working", who: helperOf(address, owner, used), label, since: now - 120000 });
      helpers.set(owner, kids);
    }
    return { heroes, helpers };
  }
  const ag = agents();
  const byAddr = new Map(ag.map((a) => [a.address, a]));
  const ts = terminals();
  const parentOf = new Map(ts.filter((t) => t.parent).map((t) => [t.address, t.parent]));
  const top = (addr) => {
    let best = null;
    for (let p = parentOf.get(addr), n = 0; p && n < 12; p = parentOf.get(p), n++) if (byAddr.has(p)) best = p;
    return best;
  };
  const heroes = ag.filter((a) => !top(a.address));
  const helpers = new Map();
  const taken = new Map();
  for (const t of ts) {
    if (!t.parent || t.state !== "live") continue;
    const owner = top(t.address);
    if (!owner) continue;
    const used = taken.get(owner) ?? new Set();
    taken.set(owner, used);
    const who = helperOf(t.address, owner, used);
    used.add(who.id);
    const a = byAddr.get(t.address);
    const kids = helpers.get(owner) ?? [];
    kids.push({ t, agent: a, status: a?.status ?? t.status ?? "idle", who, label: t.name || t.template || a?.program?.name || t.program?.name || t.address });
    helpers.set(owner, kids);
  }
  // Out of Herdr's sight: Claude Code background commands and built-in sub-agents (tools/tasks.py).
  for (const x of shared("herdventure.tasks")?.list ?? []) {
    if (!byAddr.has(x.terminal)) continue;
    const owner = top(x.terminal) ?? x.terminal;
    const used = taken.get(owner) ?? new Set();
    taken.set(owner, used);
    const address = `${x.terminal}:${x.id}`;
    const who = helperOf(address, owner, used);
    used.add(who.id);
    const kids = helpers.get(owner) ?? [];
    kids.push({ t: { address, virtual: x.kind, terminal: x.terminal, task: x }, agent: null, status: "working", who, label: x.label, since: x.since });
    helpers.set(owner, kids);
  }
  return { heroes, helpers };
}

// Asks tools/tasks.py (~0.1 s CPU a run) every 8 s (every 20 s with the window behind, not while hidden) and shares the
// answer with every view of the mod; whichever view's timer comes first does it.
const TASKS = `${TOOLS}/tasks.py`;
export function pollTasks(w) {
  if (w?.visible === false) return;
  const now = Date.now(), g = globalThis;
  // A busy mark older than 15 s is stale (a reload of the mod can drop an answer on the floor).
  const busy = (k) => g[k] && now - g[k] < 15000;
  const list = shared("herdventure.tasks")?.list ?? [];
  // Every second: are the shown ones still alive? A finished one goes at once.
  if (list.length && !busy("__hvAliveBusy") && now - (g.__hvAliveLast ?? 0) >= 1000) {
    g.__hvAliveBusy = now; g.__hvAliveLast = now;
    const q = (v) => `'${String(v).replace(/'/g, "'\\''")}'`;
    const script = list.map((x) => x.kind === "task"
      ? `kill -0 ${Number(x.pid) || 0} 2>/dev/null && echo ${q(x.id)}`
      : `grep -q '"finished":true' ${q(x.meta)} 2>/dev/null || echo ${q(x.id)}`).join("; ");
    exec("/bin/sh", ["-c", script || "true"], { timeout: 5000 }).then((r) => {
      const alive = new Set(r.stdout.split("\n").filter(Boolean));
      const cur = shared("herdventure.tasks")?.list ?? [];
      const left = cur.filter((x) => alive.has(x.id) || !list.some((y) => y.id === x.id));
      if (left.length !== cur.length) setShared("herdventure.tasks", { list: left });
    }).catch(() => {}).finally(() => { g.__hvAliveBusy = 0; });
  }
  if (busy("__hvTasksBusy") || now - (g.__hvTasksLast ?? 0) < (w?.active === false ? 20000 : 8000)) return;
  g.__hvTasksBusy = now; g.__hvTasksLast = now;
  exec("/bin/sh", ["-c", `python3 ${TASKS}`], { timeout: 10000 }).then((r) => {
    if (r.code !== 0) return;
    const found = JSON.parse(r.stdout);
    // setShared redraws every mod: only when the list changed.
    if (JSON.stringify(found) !== JSON.stringify(shared("herdventure.tasks")?.list ?? [])) setShared("herdventure.tasks", { list: found });
  }).catch(() => {}).finally(() => { g.__hvTasksBusy = 0; });
}

// How long an agent has been in its state (agents() `since`): working for…, else since its last work.
function span(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return null;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), H = tr("time.h");
  return h < 24 ? `${h}${H} ${m % 60}m` : `${Math.floor(h / 24)}${tr("time.d")} ${h % 24}${H}`;
}
export function sinceLabel(a, now = Date.now()) {
  if (!a?.since) return null;
  const s = span(now - a.since), fresh = s === null, d = s ?? tr("time.now");
  if (a.status === "working") return { short: d, long: tr("since.working", d, fresh) };
  if (a.status === "blocked") return { short: d, long: tr("since.blocked", d, fresh) };
  return { short: tr("since.short", d, fresh), long: tr("since.long", d, fresh) };
}

function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// The hero an agent plays: the one picked by right-click, else one from its address.
export function heroOf(address) {
  if (isDemo(address)) return HEROES.find((h) => h.id === DEMO_HERO[address.split(":").slice(0, 2).join(":")]) ?? HEROES[0];
  const picked = shared("herdventure.hero")?.[address];
  return HEROES.find((h) => h.id === picked) ?? HEROES[hash(address) % HEROES.length];
}

export function nextHero(address) {
  if (isDemo(address)) return;
  const i = HEROES.indexOf(heroOf(address));
  setShared("herdventure.hero", { ...(shared("herdventure.hero") ?? {}), [address]: HEROES[(i + 1) % HEROES.length].id });
}

// One frame, clipped out of the atlas. `scale` is screen px per art px.
export function sprite(hero, row, frame, scale, left = false) {
  if (hd(hero)) {
    const d = hdSide(scale);
    const [r, sheet] = HD_ROW[row] ?? [0];
    const file = sheet === "walk" ? `${hero}-walk-${HD.ver}.png` : `${hero}${left ? "-l" : ""}-${HD.ver}.png`;
    return div().relative().size(d).flex_none().overflow_hidden()
      .child(image(`${ART}/hd/${file}`).absolute().left(-frame * d).top(-r * d).w(d * 4).h(d * (sheet === "walk" ? 2 : 6)));
  }
  if (row === "skill") row = "work";
  const cw = CW * scale, ch = CH * scale;
  const walk = row === "walk_r" || row === "walk_l";
  const file = left && !walk ? `${hero}-l-${W.ver}.png` : `${hero}-${W.ver}.png`;
  return div().relative().w(cw).h(ch).flex_none().overflow_hidden()
    .child(image(`${ART}/${file}`).absolute().left(-frame * cw).top(-ROW[row] * ch).w(cw * 4).h(ch * 7));
}

// Drops a status glyph or spinner an agent puts before its title.
export const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// The row a status shows when the hero stands still.
export function restRow(status) {
  return { working: "work", blocked: "blocked", done: "happy", idle: "idle" }[status] ?? "idle";
}

// A click on a helper: a sub-agent terminal is peeked; a hidden one (background command or built-in
// sub-agent) opens the helper modal (watch.js), which follows it live.
export function openHelper(t, run, who) {
  if (isDemo(t.address)) return;
  const x = t.task;
  if (!x) { run("terminal.peek", { terminal: t.address }); return; }
  openOverlay({ mod: "herdventure", kind: "dialog", width: 760, height: 500, frame: "none", props: { watch: { ...x, who } } });
}
