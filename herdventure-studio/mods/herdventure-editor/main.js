// A VS Code-like editor pane: tabs of files and diffs opened from the Files and Source Control panels.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, Scrollbar, v_virtual_list } from "gpui-base";
import { panes, exec, readTextFile, theme, settings, window, props, run } from "herdr";

// Filled by herdventure-files and herdventure-changes: one group of tabs per Herdr tab.
const editor = globalThis[Symbol.for("herdventure.editor")] ??= { groups: new Map(), version: 0 };
const STORE = "herdventure-editor:";
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", arb: "json" };
// Syntax colors for a dark page (the Herdventure theme), or a light one.
const SYNTAX_DARK = { keyword: "#b9a4ff", string: "#7fdcae", comment: "#76728f", function: "#8fb2ff", type: "#7fd6dc", number: "#f5c07a", constant: "#ff9aa6", heading: "#a99bff", link: "#8fb2ff" };
const SYNTAX_LIGHT = { keyword: "#0000ff", string: "#a31515", comment: "#008000", function: "#795e26", type: "#267f99", number: "#098658", constant: "#0070c1", heading: "#800000", link: "#0000ee" };
function syntax() {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(theme()?.background ?? "");
  const lum = m ? (299 * parseInt(m[1], 16) + 587 * parseInt(m[2], 16) + 114 * parseInt(m[3], 16)) / 1000 : 0;
  return lum > 140 ? SYNTAX_LIGHT : SYNTAX_DARK;
}

const wideGlyph = /[\p{Ideographic}\p{Emoji_Presentation}\p{Extended_Pictographic}ᄀ-ᅟ⺀-꓏가-힣︐-︙︰-﹯！-｠￠-￦]/gu;
function displayColumns(text) {
  let columns = text.length;
  for (const glyph of text.match(wideGlyph) ?? []) if (glyph.length === 1) columns++;
  return columns;
}
const rowHeight = size => Math.ceil(size * 1.8), charWidth = size => size * 0.64;
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

function diffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

async function readFile({ root, path, on }) {
  const text = await readTextFile(`${root}/${path}`, { on });
  if (text === null) throw new Error("This file is no longer available");
  if (text.includes("\0")) throw new Error("Binary file · no text preview");
  return text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : text;
}

async function readDiff(file) {
  const { root, path, on, kind, fresh } = file;
  let lines;
  if (fresh) {
    const text = (await readFile(file)).replace(/\n$/, "").split("\n");
    lines = [`@@ -0,0 +1,${text.length} @@`, ...text.map(l => `+${l}`)];
  } else {
    const args = kind === "commit"
      ? ["show", "--format=", "-m", "--first-parent", "--no-ext-diff", "--no-textconv", "--no-color", file.commit, "--", path]
      : ["diff", ...(kind === "staged" ? ["--cached"] : []), "--no-ext-diff", "--no-textconv", "--no-color", "--", path];
    const r = await exec("git", [...READ, "--literal-pathspecs", ...args], { cwd: root, on });
    if (r.code !== 0) throw new Error(r.stderr);
    const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
    lines = first < 0 ? ["No changes"] : all.slice(first);
  }
  return lines.slice(0, 3000).map(line => line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line).join("\n");
}

export default class Viewer extends View {
  init(_props, cx) {
    this.group = props()?.group;
    if (!editor.groups.has(this.group)) {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(STORE + this.group)); } catch {}
      editor.groups.set(this.group, saved?.tabs ? saved : { tabs: [], active: null });
    }
    this.seen = null; this.shown = null; this.code = null; this.text = null; this.rows = []; this.longest = 0; this.due = 0;
    this.sync(cx);
    cx.timer.every(250, cx => this.sync(cx));
  }

  tabs() { return editor.groups.get(this.group) ?? { tabs: [], active: null }; }

  active() { const g = this.tabs(); return g.tabs.find(t => t.id === g.active) ?? null; }

  // Follows clicks in the side panels, and rereads the shown file every 2s so edits show up.
  sync(cx) {
    const changed = this.seen !== editor.version;
    if (changed) {
      this.seen = editor.version;
      localStorage.setItem(STORE + this.group, JSON.stringify(this.tabs()));
    }
    const file = this.active();
    if ((file?.id ?? null) !== this.shown) {
      this.shown = file?.id ?? null;
      this.code?.release(); this.code = null; this.text = null; this.rows = []; this.error = null; this.due = 0;
      cx.notify();
    } else if (changed) cx.notify();
    if (!file || this.loading === file.id || Date.now() < this.due || (this.due && window()?.active === false)) return;
    this.loading = file.id;
    cx.spawn(async cx => {
      try {
        const text = await (file.kind === "file" ? readFile(file) : readDiff(file));
        if (this.shown !== file.id || (text === this.text && !this.error)) return;
        this.error = null; this.text = text;
        if (file.kind === "file") {
          if (this.code) this.code.set_value(text);
          else {
            const ext = file.path.includes(".") ? file.path.split(".").pop() : "txt";
            this.code = EditorState.new({ language: LANG[ext] ?? ext, readonly: true, value: text, font_family: "Menlo", font_size: 14, syntax: syntax() });
          }
        } else {
          this.rows = diffRows(text.split("\n"));
          this.longest = this.rows.reduce((n, row) => Math.max(n, displayColumns(row.text)), 0);
        }
        cx.notify();
      } catch (e) {
        if (this.shown === file.id) { this.error = String(e?.message ?? e); this.text = null; cx.notify(); }
      } finally {
        if (this.loading === file.id) this.loading = null;
        if (this.shown === file.id) this.due = Date.now() + 2000;
      }
    });
  }

  select(id, cx) { this.tabs().active = id; editor.version++; this.sync(cx); }

  closePane() {
    const pane = panes().find(p => p.tab === this.group && p.mod === "herdventure-editor");
    if (pane) run("pane.close", { pane: pane.pane });
  }

  close(id, cx) {
    const g = this.tabs(), i = g.tabs.findIndex(t => t.id === id);
    if (i < 0) return;
    g.tabs.splice(i, 1);
    if (g.active === id) g.active = (g.tabs[i] ?? g.tabs[i - 1])?.id ?? null;
    editor.version++;
    this.sync(cx);
    if (!g.tabs.length) this.closePane();
  }

  button(id, label, onClick, t) {
    return div().id(id).h(22).px(8).flex_none().flex().items_center().cursor_pointer().bg(t.raised).border_1().border_color(t.border).text_size(11)
      .on_click((_e, cx) => onClick(cx)).child(label);
  }

  tab(file, t) {
    const on = file.id === this.shown, name = file.path.split("/").pop();
    return h_flex().id(`tab-${file.id}`).h_full().flex_none().max_w(240).px(10).gap(8).items_center().cursor_pointer().border_r(1).border_color(t.border)
      .bg(on ? t.input : t.raised).text_color(on ? t.foreground : t.dim)
      .on_click((_e, cx) => this.select(file.id, cx))
      .child(div().min_w(0).truncate().child(file.kind === "file" ? name : `${name} (${file.kind === "staged" ? "Index" : file.kind === "commit" ? file.commit.slice(0, 7) : "Diff"})`))
      .child(div().id(`close-${file.id}`).w(14).flex_none().text_center().cursor_pointer()
        .on_click((_e, cx) => { cx.stop_propagation(); this.close(file.id, cx); }).child("×"));
  }

  diffRow({ kind, number, text }, t, size, gutter) {
    const height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(height).flex_none().gap(10).when(kind === "+", (e) => e.bg("#00a0002a")).when(kind === "-", (e) => e.bg("#e000002a"))
      .child(div().w(gutter).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  body(file, t) {
    const font = settings(), size = font.font_size;
    if (this.error || this.text === null) return div().p(12).text_color(t.dim).child(this.error || (file ? "Loading…" : "Click a file in Files or Source Control"));
    if (file.kind === "file") return Editor.new(this.code).font_family("Menlo").text_size(14).text_color(t.foreground).flex_1().min_h(0);
    const gutter = Math.ceil(Math.max(4, String(this.rows.reduce((n, r) => Math.max(n, r.number ?? 0), 0)).length) * charWidth(size)) + 2;
    return div().flex_1().min_h(0).relative().font_family(font.font_family ?? "JetBrains Mono").text_size(size)
      .child(div().id("viewer-diff-x").size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(Math.max(300, this.longest * charWidth(size) + gutter + 20)).h_full().child(v_virtual_list("viewer-diff", this.rows.length, rowHeight(size), (i) => String(i),
          (range) => this.rows.slice(range.start, range.end).map((row) => this.diffRow(row, t, size, gutter))).size_full())))
      .child(Scrollbar.vertical("viewer-diff").viewport_from_layout().absolute().inset_0());
  }

  render(_cx) {
    const t = theme(), file = this.active(), list = this.tabs().tabs;
    return v_flex().id("viewer").size_full().min_h(0).overflow_hidden().bg(t.input).text_color(t.foreground).text_size(13)
      .child(h_flex().id("viewer-tabs").h(30).flex_none().overflow_x_scroll().bg(t.raised).border_b(1).border_color(t.border).children(list.map(f => this.tab(f, t))))
      .when(Boolean(file), (e) => e.child(h_flex().h(30).flex_none().px(8).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`${file.root.split("/").pop()}/${file.path}`))
        .when(file.kind !== "file", (e) => e.child(this.button("open-file", "Open File", (cx) => {
          const g = this.tabs(), id = JSON.stringify([file.on, file.root, file.path, "file"]);
          if (!g.tabs.some(f => f.id === id)) g.tabs.push({ id, root: file.root, path: file.path, on: file.on, kind: "file" });
          this.select(id, cx);
        }, t)))
        .when(!file.on, (e) => e.child(this.button("vscode", "Edit in VS Code", (cx) => cx.spawn(async () => { await exec("open", ["-a", "Visual Studio Code", `${file.root}/${file.path}`]); }), t)))))
      .child(this.body(file, t));
  }
}
