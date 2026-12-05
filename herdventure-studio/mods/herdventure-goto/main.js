// Go to File (cmd-p), as VS Code's Quick Open: every file of the space's workspace folders
// (a VS Code .code-workspace, else the focused pane's repo or folder), fuzzy matched as you type.
// ↑/↓ and Enter open it in the herdventure-editor pane beside the terminal; recent files come first.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, theme, props, closeOverlay, run, appHome, home, shared } from "herdr";

// Spaces that show a VS Code workspace (the same as herdventure-files and herdventure-changes): the space's
// name in workspaces.json ({ "space name": "~/path/x.code-workspace" }) in the app's folder, else a
// *.code-workspace in the space's folder or its parent.
// What was picked in the Files panel's header for a space (shared "herdventure.workspaces": a
// .code-workspace or a plain folder): it comes before workspaces.json and the guess.
function chosen(space) {
  const p = space && shared("herdventure.workspaces")?.[space.id];
  return !p ? null : p.endsWith(".code-workspace") ? { workspace: p } : { folder: p };
}
async function workspaceOf(name, folder) {
  let names = {};
  try { names = JSON.parse((await readTextFile(`${appHome()}/workspaces.json`)) ?? "{}") ?? {}; } catch { /* none */ }
  if (name && names[name]) return names[name].replace(/^~(?=\/)/, home());
  if (!folder) return null;
  const find = 'for d in "$1" "$(dirname "$1")"; do for f in "$d"/*.code-workspace; do [ -f "$f" ] && { echo "$f"; exit 0; }; done; done';
  try { return (await exec("/bin/sh", ["-c", find, "find", folder], { timeout: 3000 })).stdout.trim().split("\n")[0] || null; } catch { return null; }
}
const MAX_FILES = 60000, SHOWN = 14;
const cache = globalThis[Symbol.for("herdventure-goto.files")] ??= new Map(); // folder -> paths

function where() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { on, name: on ? null : space?.name, folder: space?.folder, cwd: pane?.cwd || f?.cwd || space?.folder, pick: on ? null : chosen(space) };
}

// The workspace's folders: [{ name, dir }].
async function folders({ on, name, folder, cwd, pick }) {
  if (pick?.folder) return [{ name: pick.folder.split("/").pop(), dir: pick.folder }];
  const workspace = on ? null : pick?.workspace ?? await workspaceOf(name, folder || cwd);
  if (workspace) {
    const base = workspace.slice(0, workspace.lastIndexOf("/"));
    return JSON.parse(await readTextFile(workspace)).folders.map((f) => ({
      name: f.name ?? f.path.split("/").pop(), dir: f.path.startsWith("/") ? f.path : `${base}/${f.path}`.replace(/\/\.\//g, "/"),
    }));
  }
  if (!cwd) return [];
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
  const dir = top.code === 0 ? top.stdout.trim() : cwd;
  return [{ name: dir.split("/").pop(), dir }];
}

// Files a folder holds: git's tracked and unignored ones, else a plain walk without the usual noise.
async function list(dir, on) {
  const git = await exec("git", ["--no-optional-locks", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: dir, on });
  if (git.code === 0) return [...new Set(git.stdout.split("\0").filter(Boolean))].slice(0, MAX_FILES);
  const r = await exec("find", [".", "-type", "f", "-not", "-path", "*/.git/*", "-not", "-path", "*/node_modules/*",
    "-not", "-path", "*/build/*", "-not", "-path", "*/.dart_tool/*", "-not", "-name", ".DS_Store"], { cwd: dir, on });
  return r.stdout.split("\n").filter(Boolean).map((p) => p.replace(/^\.\//, "")).slice(0, MAX_FILES);
}

// Fuzzy match of q (lower case, no spaces) in s: matched positions and a score, or null.
// Consecutive letters, word starts and matches inside the file name count most.
function fuzzy(q, s, low) {
  const base = s.lastIndexOf("/") + 1;
  const run = (from) => {
    const pos = [];
    let i = from, sc = 0, prev = -2;
    for (const ch of q) {
      const j = low.indexOf(ch, i);
      if (j < 0) return null;
      if (j === prev + 1) sc += 12;
      const before = s[j - 1];
      if (j === 0 || j === base || "/_-. ".includes(before) || (before && before === before.toLowerCase() && s[j] !== s[j].toLowerCase())) sc += 9;
      sc += 1;
      pos.push(j); prev = j; i = j + 1;
    }
    return { pos, sc };
  };
  const inName = run(base);
  if (inName) return { pos: inName.pos, sc: inName.sc + 40 + (low.slice(base).startsWith(q) ? 30 : 0) - s.length * 0.02 };
  const any = run(0);
  return any ? { pos: any.pos, sc: any.sc - s.length * 0.05 } : null;
}

// Opens a file in the viewer pane of the focused tab (the same shared group herdventure-files uses).
const editor = globalThis[Symbol.for("herdventure.editor")] ??= { groups: new Map(), version: 0 };
function openInViewer(file) {
  const f = focused();
  if (!f?.tab) return;
  let group = editor.groups.get(f.tab);
  if (!group) {
    try { group = JSON.parse(localStorage.getItem(`herdventure-editor:${f.tab}`)); } catch {}
    if (!group?.tabs) group = { tabs: [], active: null };
    editor.groups.set(f.tab, group);
  }
  const id = JSON.stringify([file.on, file.root, file.path, file.kind]), i = group.tabs.findIndex((t) => t.id === id);
  if (i < 0) group.tabs.push({ id, ...file }); else group.tabs[i] = { id, ...file };
  while (group.tabs.length > 8) group.tabs.shift();
  group.active = id;
  editor.version++;
  const here = panes().filter((p) => p.tab === f.tab);
  if (here.some((p) => p.mod === "herdventure-editor")) return;
  const beside = (here.find((p) => p.pane === f.pane && p.terminal) ?? here.find((p) => p.terminal))?.pane;
  if (!beside) return;
  run("pane.split", { direction: "right", pane: beside, mod: "herdventure-editor", props: { group: f.tab } });
  run("pane.focus", { pane: beside });
}

const RECENT = "herdventure-goto:recent";
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) ?? "[]"); } catch { return []; } };

export default class QuickOpen extends View {
  init(_props, cx) {
    this.q = ""; this.at = 0; this.files = []; this.loading = true;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search files by name" });
    this.input.on("change", (_e, cx) => { this.q = this.input.value(); this.at = 0; this.results = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.open(this.matches()[this.at]));
    this.input.focus();
    cx.timer.after(400, () => this.input.focus());
    this.place = where();
    cx.spawn(async (cx) => {
      try {
        this.folders = await folders(this.place);
        const multi = this.folders.length > 1;
        const gather = () => this.folders.flatMap((f) => (cache.get(f.dir) ?? []).map((p) => ({ dir: f.dir, rel: p, path: multi ? `${f.name}/${p}` : p })));
        if (this.folders.every((f) => cache.has(f.dir))) { this.files = gather(); this.loading = false; this.results = null; cx.notify(); }
        await Promise.all(this.folders.map(async (f) => cache.set(f.dir, await list(f.dir, this.place.on))));
        this.files = gather(); this.results = null;
      } catch (e) { this.error = String(e); }
      this.loading = false;
      cx.notify();
    });
  }

  close() { closeOverlay(props().overlay); }

  matches() {
    if (this.results) return this.results;
    const q = this.q.toLowerCase().replace(/\s+/g, "");
    let out;
    if (!q) {
      const byKey = new Map(this.files.map((f) => [`${f.dir}\0${f.rel}`, f]));
      out = recent().map((k) => byKey.get(k)).filter(Boolean).map((f) => ({ f, pos: [], recent: true }));
    } else {
      out = [];
      for (const f of this.files) {
        const m = fuzzy(q, f.path, f.low ??= f.path.toLowerCase());
        if (m) out.push({ f, pos: m.pos, sc: m.sc });
      }
      out.sort((a, b) => b.sc - a.sc || a.f.path.length - b.f.path.length);
      out = out.slice(0, 200);
    }
    return (this.results = out);
  }

  open(m) {
    if (!m) return;
    const k = `${m.f.dir}\0${m.f.rel}`;
    localStorage.setItem(RECENT, JSON.stringify([k, ...recent().filter((x) => x !== k)].slice(0, 30)));
    openInViewer({ root: m.f.dir, path: m.f.rel, on: this.place.on, kind: "file" });
    this.close();
  }

  // Text with the matched letters drawn in the accent colour.
  marked(text, offset, pos, t, color, size) {
    const on = new Set(pos.map((p) => p - offset).filter((p) => p >= 0 && p < text.length));
    const runs = [];
    for (let i = 0; i < text.length; i++) {
      const hit = on.has(i);
      if (runs.length && runs.at(-1).hit === hit) runs.at(-1).s += text[i]; else runs.push({ hit, s: text[i] });
    }
    return h_flex().min_w(0).flex_shrink(1).overflow_hidden().text_size(size)
      .children(runs.map((r) => div().flex_none().text_color(r.hit ? t.accent : color).when(r.hit, (e) => e.font_semibold()).child(r.s)));
  }

  render() {
    const t = theme(), all = this.matches();
    this.at = Math.min(this.at, Math.max(0, all.length - 1));
    const start = Math.max(0, Math.min(this.at - SHOWN + 3, all.length - SHOWN));
    const shown = all.slice(start, start + SHOWN);
    const row = (m, i) => {
      const p = m.f.path, cut = p.lastIndexOf("/") + 1, name = p.slice(cut), dir = p.slice(0, Math.max(0, cut - 1));
      const sel = i === this.at;
      return h_flex().id(`qo-${i}`).h(30).flex_none().px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .when(sel, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click(() => this.open(m))
        .child(div().w(14).flex_none().text_size(12).text_color(t.dim).child(m.recent ? "◷" : "▫"))
        .child(this.marked(name, cut, m.pos, t, t.foreground, 13))
        .child(div().flex_1().min_w(0).child(this.marked(dir, 0, m.pos, t, t.dim, 11.5)));
    };
    const status = this.error ? this.error
      : this.loading && !this.files.length ? "Reading the workspace…"
      : !this.q ? (all.length ? "" : `${this.files.length.toLocaleString()} files · type to search`)
      : all.length ? "" : "No matching files";
    return v_flex().id("herdventure-goto").track_focus(this.handle).w_full().min_h(0).p(12).gap(8).bg(t.popover ?? t.chrome).text_color(t.foreground)
      .on_key_down((e, cx) => {
        const n = all.length;
        if (e.key === "escape") return this.close();
        if (e.key === "down" || (e.key === "n" && e.modifiers.control)) this.at = n ? (this.at + 1) % n : 0;
        else if (e.key === "up" || (e.key === "p" && e.modifiers.control)) this.at = n ? (this.at + n - 1) % n : 0;
        else if (e.key === "pagedown") this.at = Math.min(n - 1, this.at + SHOWN);
        else if (e.key === "pageup") this.at = Math.max(0, this.at - SHOWN);
        else return;
        cx.stop_propagation(); cx.notify();
      })
      .child(h_flex().h(34).flex_none().px(10).gap(8).items_center().rounded(8).border_1().border_color(t.accent).bg(t.input)
        .child(div().text_size(13).text_color(t.dim).child("⌕"))
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(this.loading ? "…" : `${this.files.length.toLocaleString()} files`)))
      .when(!this.q && all.length > 0, (e) => e.child(div().px(10).text_size(11).text_color(t.dim).child("recently opened")))
      .child(v_flex().flex_none().gap(1).children(shown.map((m, i) => row(m, start + i))))
      .when(Boolean(status), (e) => e.child(div().px(10).py(6).text_size(12).text_color(t.dim).child(status)));
  }
}
