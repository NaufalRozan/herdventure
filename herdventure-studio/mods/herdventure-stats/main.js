// This Mac at a glance, under the Herdventure island: CPU (with a short history), memory,
// disk, battery, network and the busiest processes. One sh run every few seconds while the
// window shows; nothing needs sudo.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, window, checking, shared } from "herdr";

// English, or Indonesian while the Herdventure's EN / ID button says so (shared "herdventure.lang").
const ID = { "up": "nyala", "free": "kosong", "Battery": "Baterai", "d": "h", "h": "j" };
const L = (s) => (shared("herdventure.lang") === "id" ? ID[s] ?? s : s);

// Every 4 s while the window is in front, every 12 s behind other windows, not at all hidden.
const EVERY = 4000, BEHIND = 12000, HISTORY = 48;
const SCRIPT = `
echo @cpu; iostat -n0 -c 2 -w 1 | tail -1
echo @vm; vm_stat
echo @sys; sysctl -n hw.memsize hw.ncpu machdep.cpu.brand_string kern.boottime
echo @swap; sysctl -n vm.swapusage
echo @df; df -k /System/Volumes/Data | tail -1
echo @batt; pmset -g batt | tail -n +2
echo @net; netstat -ibn | awk '$1=="en0" && $3 ~ /Link/ {print $7, $10; exit}'
echo @ps; ps -Aceo pcpu,rss,comm -r | sed -n 2,4p
`;

const GB = 1024 ** 3;
const gb = (b) => (b / GB >= 10 ? (b / GB).toFixed(0) : (b / GB).toFixed(1));
const rate = (b) => (b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB/s` : b >= 1024 ? `${(b / 1024).toFixed(0)} KB/s` : `${Math.round(b)} B/s`);
function since(sec) {
  const s = Date.now() / 1000 - sec, d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}${L("d")} ${h}${L("h")}` : h ? `${h}${L("h")} ${m}m` : `${m}m`;
}

function parse(text) {
  const part = {};
  let cur = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("@")) { cur = line.slice(1).trim(); part[cur] = []; } else if (cur && line.trim()) part[cur].push(line);
  }
  const out = {};
  // iostat's second sample (the last second): us sy id load-1m load-5m load-15m.
  const [us, sy, , l1] = (part.cpu?.[0] ?? "").trim().split(/\s+/).map(Number);
  out.cpu = Math.min(100, (us || 0) + (sy || 0));
  out.load = Number.isFinite(l1) ? l1.toFixed(2) : null;
  const vm = (part.vm ?? []).join("\n");
  const page = +(/page size of (\d+)/.exec(vm)?.[1] ?? 16384);
  const pg = (name) => +(new RegExp(`${name}:\\s+(\\d+)`).exec(vm)?.[1] ?? 0) * page;
  const [mem, ncpu, chip, boot] = part.sys ?? [];
  out.memTotal = +mem; out.ncpu = +ncpu; out.chip = chip; out.boot = +(/sec = (\d+)/.exec(boot ?? "")?.[1] ?? 0);
  // As Activity Monitor's "Memory Used": app memory + wired + compressed.
  out.memUsed = Math.min(out.memTotal, pg("Anonymous pages") - pg("Pages purgeable") + pg("Pages wired down") + pg("Pages occupied by compressor"));
  out.swap = (part.swap?.[0] ?? "").match(/used = ([\d.]+)M/)?.[1] * 1024 * 1024 || 0;
  const df = (part.df?.[0] ?? "").trim().split(/\s+/);
  out.diskTotal = +df[1] * 1024; out.diskFree = +df[3] * 1024;
  const batt = (part.batt ?? []).join(" ");
  if (/\d+%/.test(batt)) out.batt = { pct: +/(\d+)%/.exec(batt)[1], state: /; ([a-z ]+);/.exec(batt)?.[1] ?? "", left: /(\d+:\d+) remaining/.exec(batt)?.[1] };
  const [rx, tx] = (part.net?.[0] ?? "").split(" ").map(Number);
  out.rx = rx; out.tx = tx;
  out.top = (part.ps ?? []).map((l) => { const m = /^\s*([\d.]+)\s+(\d+)\s+(.+)$/.exec(l); return m && { cpu: +m[1], rss: +m[2] * 1024, name: m[3] }; }).filter(Boolean);
  return out;
}

export default class Sysmon extends View {
  init(_p, cx) {
    this.s = null; this.hist = [];
    if (checking()) return;
    this.poll(cx);
    cx.timer.every(EVERY, (cx) => this.poll(cx));
    this.last = 0;
  }

  poll(cx) {
    if (this.busy) return;
    let w = null;
    try { w = window(); } catch { /* keep going */ }
    if (w?.visible === false && this.s) return;
    if (w?.active === false && this.s && Date.now() - this.last < BEHIND - 500) return;
    this.last = Date.now();
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/bin/sh", ["-c", SCRIPT], { timeout: 15000 });
        const s = parse(r.stdout), now = Date.now();
        if (this.s?.rx != null && s.rx != null && this.at) {
          const dt = (now - this.at) / 1000;
          s.down = Math.max(0, (s.rx - this.s.rx) / dt); s.up = Math.max(0, (s.tx - this.s.tx) / dt);
        }
        this.at = now; this.s = s; this.error = null;
        this.hist = [...this.hist, s.cpu].slice(-HISTORY);
      } catch (e) { this.error = String(e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  bar(pct, t, low = false) {
    const bad = low ? 100 - pct : pct; // a battery is in trouble when it runs low
    const c = bad >= 85 ? "#ff6b6b" : bad >= 60 ? t.blocked : low ? t.done : t.accent;
    return div().relative().flex_1().h(8).rounded(4).bg(t.raised).overflow_hidden()
      .child(div().absolute().left(0).top(0).h_full().rounded(4).bg(c).w(`${Math.max(2, Math.min(100, pct))}%`));
  }

  line(label, pct, value, t, low = false) {
    return h_flex().h(16).gap(8).items_center()
      .child(div().w(42).flex_none().text_size(11).text_color(t.dim).child(label))
      .child(pct == null ? div().flex_1() : this.bar(pct, t, low))
      .child(div().w(118).flex_none().text_right().text_size(11).text_color(t.foreground).truncate().child(value));
  }

  spark(t) {
    const h = this.hist, H = 26;
    return h_flex().h(H).gap(1).items_end().flex_1().min_w(0).overflow_hidden()
      .children(Array.from({ length: HISTORY }, (_, i) => {
        const v = h[i - (HISTORY - h.length)];
        return div().flex_1().rounded(1).h(v == null ? 1 : Math.max(1, (v / 100) * H))
          .bg(v == null ? t.raised : v >= 85 ? "#ff6b6b" : v >= 60 ? t.blocked : t.accent).opacity(v == null ? 1 : 0.85);
      }));
  }

  render() {
    const t = theme(), s = this.s;
    const card = v_flex().size_full().min_h(0).px(10).py(8).gap(5).bg(t.chrome).text_color(t.foreground);
    if (!s) return card.child(div().text_size(11).text_color(t.dim).child(this.error ?? "Membaca status Mac…"));
    const memPct = (s.memUsed / s.memTotal) * 100, diskPct = (1 - s.diskFree / s.diskTotal) * 100;
    const b = s.batt;
    const plug = b && /charg|AC/i.test(b.state) && !/discharging/.test(b.state);
    return card
      .child(h_flex().gap(6).items_center()
        .child(div().font_semibold().text_size(12.5).text_color(t.accent).child("Mac"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim)
          .child(`${s.chip ?? ""} · ${s.ncpu} core · ${gb(s.memTotal)} GB · ${L("up")} ${since(s.boot)}`)))
      .child(h_flex().gap(8).items_end()
        .child(v_flex().w(42).flex_none()
          .child(div().text_size(11).text_color(t.dim).child("CPU"))
          .child(div().text_size(15).font_semibold().child(`${Math.round(s.cpu)}%`)))
        .child(this.spark(t))
        .child(div().w(52).flex_none().text_right().text_size(10.5).text_color(t.dim).child(s.load ? `load ${s.load}` : "")))
      .child(this.line("RAM", memPct, `${gb(s.memUsed)} / ${gb(s.memTotal)} GB${s.swap > 0.1 * GB ? ` · swap ${gb(s.swap)}` : ""}`, t))
      .child(this.line("Disk", diskPct, `${gb(s.diskFree)} GB ${L("free")}`, t))
      .when(Boolean(b), (e) => e.child(this.line(L("Battery"), b.pct, `${b.pct}%${plug ? " ⚡" : ""}${b.left && b.left !== "0:00" ? ` · ${b.left}` : ""}`, t, true)))
      .child(h_flex().h(16).gap(8).items_center().text_size(11)
        .child(div().w(42).flex_none().text_color(t.dim).child("Net"))
        .child(div().flex_1().text_color(t.foreground).child(s.down == null ? "…" : `↓ ${rate(s.down)}   ↑ ${rate(s.up)}`)))
      .child(h_flex().gap(6).items_center().text_size(10.5).min_w(0).overflow_hidden()
        .child(div().w(42).flex_none().text_color(t.dim).child("Top"))
        .children(s.top.map((p) => h_flex().gap(3).min_w(0).flex_shrink(1)
          .child(div().min_w(0).truncate().text_color(t.foreground).child(p.name))
          .child(div().flex_none().text_color(p.cpu >= 50 ? t.blocked : t.dim).child(`${Math.round(p.cpu)}%`)))));
  }
}
