// The dialogue window: what a blocked agent is asking, its choices as buttons,
// and a reply box. Opened as an overlay with props { dialog: true, terminal }.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, run, props, closeOverlay, hc, checking } from "herdr";
import { heroOf, sprite, clean } from "./sprites.js";
import { tr } from "./i18n.js";

const HEAD = "Luminari";

// What an agent is asking: the question lines above a numbered list of choices, if any.
export function parseQuestion(text) {
  const lines = (text ?? "").split("\n").map((l) => l.replace(/[│┃]/g, " ").replace(/\s+$/, ""));
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const tail = lines.slice(-40);
  const opt = /^\s*(?:[❯›>▶]\s*)?(\d{1,2})[.)]\s+(.+?)\s*$/;
  let end = -1;
  for (let i = tail.length - 1; i >= 0; i--) if (opt.test(tail[i])) { end = i; break; }
  if (end < 0) {
    let cut = tail.length;
    for (let i = tail.length - 1; i >= Math.max(0, tail.length - 14); i--) if (/^\s*[❯›]/.test(tail[i])) { cut = i; break; }
    const last = tail.slice(0, cut).map((l) => l.trim()).filter((l) => l && !/^[─━-]+$/.test(l) && !/^[╭╰╮╯]/.test(l));
    return { question: last.slice(-8).join("\n"), options: [] };
  }
  // A choice that wraps goes on, indented past its number, on the lines below it.
  const indent = (l) => l.match(/^\s*/)[0].length;
  const textAt = (l) => indent(l.replace(/^(\s*)(?:[❯›>▶]\s*)?\d{1,2}[.)]\s+/, (m) => " ".repeat(m.length)));
  const wraps = (i, from) => i < tail.length && tail[i].trim() && !opt.test(tail[i]) && indent(tail[i]) >= textAt(tail[from]) - 1;
  while (wraps(end + 1, end)) end++;
  let start = end;
  for (let i = end - 1; i >= 0; i--) {
    if (opt.test(tail[i])) { start = i; continue; }
    let j = i;
    while (j > 0 && !opt.test(tail[j])) j--;
    if (opt.test(tail[j]) && j < i && [...Array(i - j)].every((_, k) => wraps(j + 1 + k, j))) { i = j + 1; continue; }
    break;
  }
  const options = [];
  for (let i = start; i <= end; i++) {
    const m = tail[i].match(opt);
    if (m) options.push({ key: m[1], label: m[2], selected: /^\s*[❯›>▶]/.test(tail[i]) });
    else if (options.length) options.at(-1).label += ` ${tail[i].trim()}`;
  }
  const above = [];
  let gaps = 0;
  for (let i = start - 1; i >= 0 && above.length < 7; i--) {
    const l = tail[i].trim();
    if (/^[─━╌-]+$/.test(l) || /^[╭╰╮╯]/.test(l)) break;
    if (!l) { if (above.length && ++gaps > 1) break; continue; }
    above.unshift(l);
  }
  return { question: above.join("\n"), options };
}

export function button(id, label, t, act, strong = false) {
  return div().id(id).h(26).px(10).flex().items_center().rounded(4).cursor_pointer().text_size(12)
    .bg(strong ? t.accent : t.raised).text_color(strong ? t.chrome : t.foreground).border_1().border_color(t.border)
    .hover((s) => s.bg(strong ? t.accent : t.hover).border_color(t.accent))
    .on_click((_e, cx) => { cx.stop_propagation(); act(); })
    .child(label);
}

export class Dialogue {
  constructor(cx) {
    this.addr = props().terminal;
    this.text = "";
    this.f = 0;
    this.input = InputState.new({ placeholder: tr("dlg.reply") });
    this.input.on("submit", () => this.reply());
    this.read(cx);
    cx.timer.every(1200, (cx) => this.read(cx));
    cx.timer.every(260, (cx) => { this.f = (this.f + 1) % 4; cx.notify(); });
  }

  read(cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", this.addr, "--json"]);
        const text = JSON.parse(r.stdout).text ?? "";
        if (text !== this.text) { this.text = text; cx.notify(); }
      } catch { /* the agent went away: keep the last words */ }
    });
  }

  close() { closeOverlay(props().overlay); }

  press(key) {
    if (!checking()) hc(["keys", this.addr, key]);
    this.close();
  }

  reply() {
    const text = this.input.value().trim();
    if (!text) return;
    if (!checking()) hc(["send", "--force", this.addr, text]);
    this.input.set_value("");
    this.close();
  }

  render(t) {
    const a = agents().find((x) => x.address === this.addr) ?? { address: this.addr, status: "idle", space_name: this.addr, title: "" };
    const hero = heroOf(this.addr);
    const { question, options } = parseQuestion(this.text);
    const ink = t.foreground;
    const still = a.status === "blocked";
    const row = { blocked: "blocked", working: "work", done: "happy" }[a.status] ?? "idle";
    return h_flex().size_full().gap(14).p(16).bg(t.chrome).border_2().border_color(t.accent).rounded(8).text_color(t.foreground)
      .child(v_flex().w(150).items_center().gap(6).flex_none()
        .child(div().p(6).rounded(6).bg(t.raised).border_2().border_color(t.border)
          .child(sprite(hero.id, row, this.f, 4)))
        .child(div().font_semibold().text_size(17).text_color(t.accent).child(hero.name))
        .child(div().text_size(12).text_color(t.muted).child(`${hero.cls} · ${a.program?.name ?? "Agent"}`))
        .child(div().text_size(11).text_color(t.dim).text_center().whitespace_normal().child(a.space_name || a.address))
        .child(div()))
      .child(v_flex().flex_1().h_full().min_w(0).gap(10)
        .child(v_flex().id("dlg-box").flex_1().min_h(0).p(14).gap(8).bg(t.surface).border_2().border_color(t.border).rounded(6).overflow_y_scrollbar()
          .child(div().font_semibold().text_size(15).text_color(t.accent).child(still ? tr("dlg.asks", hero.name) : hero.name))
          .child(div().whitespace_normal().text_size(13.5).text_color(ink).child(question || "…"))
          .children(options.map((o) => h_flex().id(`opt-${o.key}`).px(10).py(6).gap(8).rounded(4).cursor_pointer()
            .bg(o.selected ? t.selected : "#00000000").border_1().border_color(o.selected ? t.border : "#00000000")
            .hover((s) => s.bg(t.hover).border_color(t.accent))
            .on_click(() => this.press(o.key))
            .child(div().text_size(13).text_color(t.accent).child("▶"))
            .child(div().text_size(13).font_semibold().text_color(ink).child(`${o.key}.`))
            .child(div().flex_1().min_w(0).whitespace_normal().text_size(13).text_color(ink).child(o.label)))))
        .child(div().id("dlg-reply").h(32).px(10).flex().items_center().bg(t.input).border_1().border_color(t.border).rounded(4).cursor_text()
          .child(Input.new(this.input).w_full().h_full().text_size(13).text_color(t.foreground)))
        .child(h_flex().gap(8).justify_end()
          .when(still, (el) => el
            .child(button("dlg-esc", tr("dlg.esc"), t, () => this.press("esc")))
            .child(button("dlg-enter", tr("dlg.enter"), t, () => this.press("enter"))))
          .child(button("dlg-go", tr("dlg.go"), t, () => { run("pane.focus", { terminal: this.addr }); this.close(); }))
          .child(button("dlg-close", tr("close"), t, () => this.close()))));
  }
}
