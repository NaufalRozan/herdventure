// The guild's purse and wares, shared by the island, the Guild list and the shop window (each a
// copy of the mod with its own props, so localStorage would not reach across): shared
// "herdventure.guild" = { gold, owned: [ware ids], bag: { potion, bomb }, dress: { heroId: { dye,
// title } }, stats: { kills, bestLv, dmg: { heroId: n } }, use: { kind, t }, evT: time of the last paid event }.
// Nothing here animates or draws pictures: dyes and titles are text, so the shop costs no art.

import { shared, setShared, checking } from "herdr";
import { demoOn } from "./sprites.js";

const KEY = "herdventure.guild";

export const DYES = { gold: "#ffd23f", ruby: "#ff6b6b", jade: "#7fdcae", violet: "#b9a4ff", sky: "#8fb2ff" };
export const TITLES = ["bugSlayer", "mergeMaster", "nightOwl", "testKnight", "refactorSage", "deployRanger"];
export const PRICE = { dye: 300, title: 500, potion: 150, bomb: 250, fame: 1500 };

export function guild() {
  const g = shared(KEY) ?? {};
  return {
    gold: g.gold ?? 0, owned: g.owned ?? [], bag: { potion: 0, bomb: 0, ...(g.bag ?? {}) }, dress: g.dress ?? {},
    stats: { kills: 0, bestLv: 0, dmg: {}, ...(g.stats ?? {}) }, use: g.use ?? null, evT: g.evT ?? 0,
  };
}

// Every change goes through here: read, change, write once. Demo mode never touches the purse.
export function change(fn) {
  if (demoOn() || checking()) return false;  // `herdr-app check` runs init for real: write nothing
  const g = guild();
  const ok = fn(g);
  if (ok !== false) setShared(KEY, g);
  return ok !== false;
}

export const owns = (id) => guild().owned.includes(id);
export const dressOf = (heroId) => guild().dress[heroId] ?? {};

// A permanent ware ("dye:gold", "title:nightOwl", "fame"): paid once.
export function buy(id, cost) {
  return change((g) => {
    if (g.owned.includes(id) || g.gold < cost) return false;
    g.gold -= cost; g.owned.push(id);
  });
}

// A one-use item into the bag.
export function buyItem(kind) {
  return change((g) => {
    if (g.gold < PRICE[kind]) return false;
    g.gold -= PRICE[kind]; g.bag[kind] = (g.bag[kind] ?? 0) + 1;
  });
}

// Out of the bag and onto the island: the world copy acts on `use` once (its t).
export function useItem(kind) {
  return change((g) => {
    if (!(g.bag[kind] > 0)) return false;
    g.bag[kind] -= 1; g.use = { kind, t: Date.now() };
  });
}

// What a hero wears: a dye and a title it owns, or none (null).
export function dress(heroId, part, value) {
  return change((g) => {
    if (value && !g.owned.includes(`${part}:${value}`)) return false;
    const d = { ...(g.dress[heroId] ?? {}) };
    if (value) d[part] = value; else delete d[part];
    g.dress = { ...g.dress, [heroId]: d };
  });
}

// Gold earned for an event: each event (its time t) pays once, however many islands are open.
export function earn(n, t) {
  return change((g) => {
    if (t <= (g.evT ?? 0)) return false;
    g.evT = t; g.gold += n;
  });
}

// One island keeps the records (each open island fights its own boss): the one holding the lease,
// renewed while it lives; another takes over after 90 s without renewal.
const LEASE = "herdventure.lead";
export function leads(id) {
  if (checking()) return false;
  const l = shared(LEASE), now = Date.now();
  if (l && l.id !== id && now - l.t < 90000) return false;
  if (!l || l.id !== id || now - l.t > 30000) setShared(LEASE, { id, t: now });
  return true;
}

// The records an island gathered: kills, the highest level slain, damage per hero.
export function record({ kills, best, dmg }) {
  return change((g) => {
    g.stats.kills += kills;
    g.stats.bestLv = Math.max(g.stats.bestLv, best);
    for (const [k, v] of Object.entries(dmg)) g.stats.dmg[k] = (g.stats.dmg[k] ?? 0) + v;
  });
}

// Gold from before the shop lived in the island's own store: moved over once.
export function migrate(oldGold) {
  if (shared(KEY) || demoOn() || checking()) return;
  setShared(KEY, { gold: Number(oldGold) || 0 });
}
