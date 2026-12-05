// A lazy file browser for the focused pane's folder, with bounded read-only previews.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, window, run, appHome, home, shared, setShared, pickFiles, pickFolder } from "herdr";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// Spaces shown as a VS Code workspace (its folders, whatever the pane's folder): first what was picked
// in this panel's header (shared "herdventure.workspaces": { spaceId: a .code-workspace or a folder }),
// then by space name in <app folder>/workspaces.json ({"Space name": "~/path/x.code-workspace"}: your
// own file, not part of the layout), else a *.code-workspace in the space's folder or the one above it
// (looked up once per folder, in the background). Local machine only.
const PICKS = "herdventure.workspaces";
function chosen(space) {
  const p = space && shared(PICKS)?.[space.id];
  return !p ? null : p.endsWith(".code-workspace") ? { workspace: p } : { folder: p };
}
function choose(space, path) {
  const all = { ...(shared(PICKS) ?? {}) };
  if (path) all[space.id] = path; else delete all[space.id];
  setShared(PICKS, all);
}
const tilde = (p) => (p.startsWith(home() + "/") ? "~" + p.slice(home().length) : p);
const WS = { names: {}, found: new Map(), ready: false };
readTextFile(`${appHome()}/workspaces.json`)
  .then((t) => { try { WS.names = JSON.parse(t ?? "{}") ?? {}; } catch { /* none */ } })
  .catch(() => {})
  .finally(() => { WS.ready = true; });
function workspaceOf(name, folder) {
  const named = name && WS.names[name];
  if (named) return named.replace(/^~(?=\/)/, home());
  if (!folder || !WS.ready) return null;  // the list first: a guess must not beat it
  if (!WS.found.has(folder)) {
    WS.found.set(folder, null);
    const find = 'for d in "$1" "$(dirname "$1")"; do for f in "$d"/*.code-workspace; do [ -f "$f" ] && { echo "$f"; exit 0; }; done; done';
    exec("/bin/sh", ["-c", find, "find", folder], { timeout: 3000 })
      .then((r) => { const p = r.stdout.trim().split("\n")[0]; if (p) WS.found.set(folder, p); })
      .catch(() => {});
  }
  return WS.found.get(folder);
}

// Shows a file or diff in the editor pane beside the terminal, opening that pane if the tab has none.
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
  const id = JSON.stringify([file.on, file.root, file.path, file.kind]), i = group.tabs.findIndex(t => t.id === id);
  if (i < 0) group.tabs.push({ id, ...file }); else group.tabs[i] = { id, ...file };
  while (group.tabs.length > 8) group.tabs.shift();
  group.active = id;
  editor.version++;
  const here = panes().filter(p => p.tab === f.tab);
  if (here.some(p => p.mod === "herdventure-editor")) return;
  const beside = (here.find(p => p.pane === f.pane && p.terminal) ?? here.find(p => p.terminal))?.pane;
  if (!beside) return;
  run("pane.split", { direction: "right", pane: beside, mod: "herdventure-editor", props: { group: f.tab } });
  run("pane.focus", { pane: beside }); // The keyboard stays in the terminal.
}

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const pick = on ? null : chosen(space);
  const workspace = on ? null : pick ? pick.workspace ?? null : workspaceOf(space?.name, space?.folder || pane?.cwd);
  const cwd = workspace ? workspace.slice(0, workspace.lastIndexOf("/")) : pick?.folder || pane?.cwd || f?.cwd || space?.folder;
  return { cwd, on, space: space?.id, workspace, picked: Boolean(pick) };
}
const key = () => JSON.stringify(location());
const PER_FOLDER = 500, TOTAL = 5000;

async function directory(path, on) {
  const windowsDirectory = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // Links keep directory attributes even when dangling; check their target.
    // Other reparse points (OneDrive's folders) have no LinkType and are folders.
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + path.replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows") return windowsDirectory();
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try { r = await exec("sh", ["-c", script, "files", path], { on }); }
  catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.menu = false; this.found = []; this.note = null; this.closedAt = 0;
    this.refresh(cx);
    // A pick in the header (or in another copy of this panel) changes the key: redraw to follow it.
    cx.timer.every(500, cx => { if (key() !== this.context?.key) cx.notify(); else this.refreshIfDue(cx); });
  }

  // The header's picker: what this space shows, kept per space until set back to Automatic.
  openMenu(cx) {
    if (!this.menu && Date.now() - this.closedAt < 300) return;  // the press that just closed it
    this.menu = !this.menu; this.note = null;
    if (this.menu) {
      const space = spaces().find(s => s.active), f = focused();
      const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
      const from = space?.folder || pane?.cwd;
      this.found = [];
      if (from) cx.spawn(async cx => {
        const find = 'for d in "$1" "$(dirname "$1")"; do find "$d" -maxdepth 2 -name "*.code-workspace" -not -path "*/node_modules/*" 2>/dev/null; done | sort -u | head -12';
        try { this.found = (await exec("/bin/sh", ["-c", find, "find", from], { timeout: 4000 })).stdout.split("\n").filter(Boolean); }
        catch { /* none found */ }
        cx.notify();
      });
    }
    cx.notify();
  }

  pickWith(how, cx) {
    const space = spaces().find(s => s.active);
    if (!space) return;
    cx.spawn(async cx => {
      try {
        const p = how === "folder" ? await pickFolder({ prompt: "Show" }) : (await pickFiles({ prompt: "Show" }))?.[0];
        if (!p) return;
        if (how === "file" && !p.endsWith(".code-workspace")) { this.note = "That is not a .code-workspace file"; return; }
        choose(space, p); this.menu = false;
      } catch (e) { this.note = String(e); }
      finally { cx.notify(); }
    });
  }

  menuView(t) {
    const space = spaces().find(s => s.active), pick = chosen(space);
    const set = (p) => (cx) => { choose(space, p); this.menu = false; cx.notify(); };
    const list = pick?.workspace && !this.found.includes(pick.workspace) ? [pick.workspace, ...this.found] : this.found;
    const item = (id, label, sub, on, act) => h_flex().id(`ws-${id}`).flex_none().gap(8).px(8).py(5).rounded(6).items_center().cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => act(cx))
      .child(div().w(12).flex_none().text_color(t.accent).child(on ? "✓" : ""))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().child(label))
        .when(Boolean(sub), el => el.child(div().truncate().text_size(11).text_color(t.dim).child(sub ?? ""))));
    return v_flex().id("ws-menu").absolute().top(40).left(8).right(8).p(6).rounded(8).bg(t.raised ?? t.input).border_1().border_color(t.border).shadow_lg()
      .on_mouse_down_out((_e, cx) => { this.menu = false; this.closedAt = Date.now(); cx.notify(); })
      .child(div().px(8).pt(2).pb(4).text_size(11).text_color(t.dim).child("Show in this space"))
      .child(item("auto", "Automatic", "workspaces.json, else a .code-workspace nearby", !pick, set(null)))
      .children(list.map((p, i) => item(`found-${i}`, p.split("/").pop().replace(/\.code-workspace$/, ""), tilde(p.slice(0, p.lastIndexOf("/"))), pick?.workspace === p, set(p))))
      .child(div().h(1).my(4).flex_none().bg(t.border))
      .child(item("file", "Choose a .code-workspace…", null, false, (cx) => this.pickWith("file", cx)))
      .child(item("folder", "Choose a folder…", pick?.folder ? tilde(pick.folder) : null, Boolean(pick?.folder), (cx) => this.pickWith("folder", cx)))
      .when(Boolean(this.note), el => el.child(div().px(8).pt(4).text_size(11).text_color(t.blocked).child(this.note ?? "")));
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const workspace = path ? null : context.workspace;
    const entries = workspace
      ? JSON.parse(await readTextFile(workspace)).folders.map(f => ({ name: f.path, dir: true }))
      : await directory(path ? `${root}/${path}` : root, on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    const kept = entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used)));
    // A workspace's folders keep the order its file lists them in.
    this.entries.set(path, workspace ? kept : kept.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on, workspace } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, file: this.file });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, workspace, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.marks = {}; this.file = saved?.file ?? null; this.error = null; this.limited = false;
      this.loading = false;
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        const marks = {};
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const root = top.stdout.trim();
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${root}/${entry.slice(3)}`] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.marks = marks; this.error = null;
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[`${this.root}/${path}`];
      out.push(h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
        .when(this.file === path, el => el.bg(t.selected))
        .on_click((_e, cx) => {
          if (entry.dir) return this.toggle(path, cx);
          this.file = path;
          openInViewer({ root: this.root, path, on: this.on, kind: "file" });
          cx.notify();
        })
        .child(entry.dir ? svg(`mods/herdventure-files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(svg(`mods/herdventure-files/${entry.dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme();
    const shown = ((this.context?.workspace ?? this.root)?.split(/[\\/]/).pop() ?? "").replace(/\.code-workspace$/, "");
    return v_flex().id("files").relative().size_full().min_h(0).rounded(10).overflow_hidden().bg(t.input).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Files"))
        .child(this.on || !this.context
          ? div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim).child(shown)
          : h_flex().id("ws-pick").flex_1().min_w(0).justify_end().gap(5).items_center().cursor_pointer().rounded(6).px(6).py(3).hover(s => s.bg(t.hover))
            .when(this.menu, el => el.bg(t.hover))
            .tooltip("Pick what this space shows: a .code-workspace or a folder")
            .on_click((_e, cx) => this.openMenu(cx))
            .child(div().min_w(0).truncate().text_size(12).text_color(this.context.picked ? t.accent : t.dim).child(shown))
            .child(div().flex_none().text_size(10).text_color(t.dim).child("▾"))))
      .child(v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().p(6).children(this.rows("", 0, [], t))
        .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))))
      .when(this.menu, el => el.child(this.menuView(t)));
  }
}
