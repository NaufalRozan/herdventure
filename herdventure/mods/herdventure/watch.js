// The helper modal: what a hidden helper (a Claude Code background command or built-in sub-agent)
// is doing, live. Opened as an overlay with props { watch: task } (a tools/tasks.py entry, plus who).

import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, props, closeOverlay, run, window } from "herdr";
import { sprite, TOOLS } from "./sprites.js";
import { button } from "./dialog.js";
import { tr } from "./i18n.js";

const WATCH = `exec python3 ${TOOLS}/watch.py "$@"`;

function ago(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const S = tr("ago.s"), M = tr("ago.m");
  if (s < 60) return `${s}${S}`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}${M} ${s % 60}${S}` : `${Math.floor(m / 60)}${tr("ago.h")} ${m % 60}${M}`;
}

export class Watch {
  constructor(cx) {
    this.x = props().watch;
    this.lines = [];
    this.procs = [];
    this.tab = this.x.tab ?? "output";  // output | command | procs (a background task)
    this.done = false;
    this.loaded = false;
    this.scroll = ScrollHandle.new();
    this.read(cx);
    // Once a second while it runs and the window is in front; it stops asking once finished.
    cx.timer.every(1000, (cx) => {
      if (this.done || this.busy) return;
      try { const w = window(); if (w?.visible === false || (w?.active === false && Date.now() % 4000 > 1000)) return; } catch { /* keep going */ }
      this.read(cx);
    });
  }

  read(cx) {
    const x = this.x;
    const args = x.kind === "task" ? ["task", x.output, String(x.pid)] : ["agent", x.log, x.meta];
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/bin/sh", ["-c", WATCH, "watch", ...args], { timeout: 10000 });
        const d = JSON.parse(r.stdout);
        const grew = d.lines.length !== this.lines.length || JSON.stringify(d.lines.at(-1)) !== JSON.stringify(this.lines.at(-1));
        const procs = d.procs ?? [];
        const moved = JSON.stringify(procs) !== JSON.stringify(this.procs);
        if (grew || d.done !== this.done || !this.loaded || (moved && this.tab === "procs")) {
          this.lines = d.lines; this.done = d.done; this.loaded = true; this.procs = procs;
          if (grew && this.lines.length) this.scroll.scroll_to_item(this.lines.length - 1);
          cx.notify();
        }
      } catch { /* keep what is shown */ }
      finally { this.busy = false; }
    });
  }

  close() { closeOverlay(props().overlay); }

  tabs(t) {
    const tab = (id, label) => div().id(`tab-${id}`).h(26).px(12).flex().items_center().rounded(4).cursor_pointer().text_size(12)
      .bg(this.tab === id ? t.selected : "#00000000").text_color(this.tab === id ? t.foreground : t.muted)
      .border_1().border_color(this.tab === id ? t.accent : "#00000000")
      .hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { this.tab = id; if (id === "output" && this.lines.length) this.scroll.scroll_to_item(this.lines.length - 1); cx.notify(); })
      .child(label);
    const n = this.procs.length;
    return h_flex().gap(6).flex_none()
      .child(tab("output", tr("watch.output")))
      .child(tab("command", tr("watch.command")))
      .child(tab("procs", this.done ? tr("watch.procs") : `${tr("watch.procs")}${n ? ` · ${n}` : ""}`));
  }

  commandView(t) {
    const cmd = this.x.command || tr("watch.nocmd");
    return v_flex().id("watch-cmd").flex_1().min_h(0).p(12).bg(t.surface).border_1().border_color(t.border).rounded(6)
      .overflow_y_scrollbar()
      .children(cmd.split("\n").map((l, i) => div().id(`c${i}`).flex_none().whitespace_normal().font_family("Menlo").text_size(12)
        .text_color(/^\s*#/.test(l) ? t.dim : t.foreground).child(l || " ")));
  }

  procView(t) {
    const head = (s, w, right) => div().w(w).flex_none().when(right, (e) => e.text_right()).child(s);
    const row = (p, i) => h_flex().id(`p${p.pid}`).flex_none().h(24).px(10).gap(10).items_center().font_family("Menlo").text_size(11.5)
      .when(i % 2 === 1, (e) => e.bg(t.raised))
      .tooltip(p.depth === 0 ? (this.x.command || p.command) : p.command)
      .child(head(String(p.pid), 52, true).text_color(t.dim))
      .child(head(p.time, 64, true).text_color(t.dim))
      .child(head(`${p.cpu.toFixed(1)}%`, 52, true).text_color(p.cpu >= 50 ? t.blocked : p.cpu >= 5 ? t.working : t.dim))
      .child(head(`${p.mem} MB`, 64, true).text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().pl(p.depth * 14)
        .text_color(p.depth === 0 ? t.accent : t.foreground)
        .child(`${p.depth ? "└ " : ""}${p.depth === 0 ? `shell: ${(this.x.command || "").split("\n")[0]}` : p.command}`));
    return v_flex().flex_1().min_h(0).bg(t.surface).border_1().border_color(t.border).rounded(6)
      .child(h_flex().flex_none().h(24).px(10).gap(10).items_center().text_size(10.5).text_color(t.dim).border_b(1).border_color(t.border)
        .child(head(tr("watch.head")[0], 52, true)).child(head(tr("watch.head")[1], 64, true)).child(head(tr("watch.head")[2], 52, true)).child(head(tr("watch.head")[3], 64, true))
        .child(div().flex_1().child(tr("watch.head")[4])))
      .child(v_flex().id("watch-procs").flex_1().min_h(0).overflow_y_scrollbar()
        .children(this.procs.map(row))
        .when(!this.procs.length, (e) => e.child(div().p(12).text_size(12).text_color(t.dim)
          .child(this.done ? tr("watch.ended") : "…"))));
  }

  render(t) {
    const x = this.x, task = x.kind === "task";
    const color = { out: t.foreground, text: t.foreground, tool: t.accent, result: t.dim };
    const line = (kind, text, i) => div().id(`l${i}`).flex_none().px(12).py(kind === "text" ? 1 : 0.5).whitespace_normal()
      .when(kind === "out" || kind === "result", (e) => e.font_family("Menlo")).text_size(kind === "out" ? 12 : 12.5)
      .text_color(color[kind] ?? t.foreground)
      .child(kind === "tool" ? `▸ ${text}` : kind === "result" ? `  ${text}` : text || " ");
    return v_flex().size_full().gap(10).p(14).bg(t.chrome).border_2().border_color(t.accent).rounded(8).text_color(t.foreground)
      .child(h_flex().gap(12).items_center().flex_none()
        .child(div().p(4).rounded(6).bg(t.raised).border_1().border_color(t.border)
          .child(sprite(x.who ?? "pip", this.done ? "happy" : "work", 0, 1.6)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().truncate().font_semibold().text_size(15).text_color(t.accent).child(x.label))
          .child(h_flex().gap(6).items_center().text_size(11.5).text_color(t.dim)
            .child(div().size(6).rounded(3).bg(this.done ? t.done : t.working))
            .child(div().text_color(this.done ? t.done : t.working).child(this.done ? tr("watch.done") : task ? tr("watch.running") : tr("watch.working")))
            .child(div().child(`· ${task ? "background task" : "sub-agent"} · ${x.terminal}`))
            .when(Boolean(x.since), (e) => e.child(div().child(`· ${ago(Date.now() - x.since)}`))))))
      .when(task, (e) => e.child(this.tabs(t)))
      .when(task && this.tab === "command", (e) => e.child(this.commandView(t)))
      .when(task && this.tab === "procs", (e) => e.child(this.procView(t)))
      .when(!task || this.tab === "output", (e) => e.child(v_flex().id("watch-lines").flex_1().min_h(0).py(8).bg(t.surface).border_1().border_color(t.border).rounded(6)
        .overflow_y_scrollbar().track_scroll(this.scroll)
        .children(this.lines.map(([k, s], i) => line(k, s, i)))
        .when(this.loaded && !this.lines.length, (e) => e.child(div().px(12).text_size(12).text_color(t.dim).child(task ? tr("watch.noout") : tr("watch.nosteps"))))
        .when(!this.loaded, (e) => e.child(div().px(12).text_size(12).text_color(t.dim).child("…")))))
      .child(h_flex().gap(8).justify_end().flex_none()
        .child(button("watch-agent", tr("watch.agent"), t, () => { run("terminal.peek", { terminal: x.terminal }); this.close(); }))
        .child(button("watch-close", tr("close"), t, () => this.close(), true)));
  }
}
