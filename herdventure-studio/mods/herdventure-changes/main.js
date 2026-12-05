import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, window, run, appHome, home, shared } from "herdr";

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

// Spaces shown as a VS Code workspace (its folders, whatever the pane's folder): by space name in
// <app folder>/workspaces.json ({"Space name": "~/path/x.code-workspace"}: your own file, not part of
// the layout), else a *.code-workspace in the space's folder or the one above it (looked up once per
// folder, in the background). Local machine only.
// What was picked in the Files panel's header for a space (shared "herdventure.workspaces": a
// .code-workspace or a plain folder): it comes before workspaces.json and the guess.
function chosen(space) {
  const p = space && shared("herdventure.workspaces")?.[space.id];
  return !p ? null : p.endsWith(".code-workspace") ? { workspace: p } : { folder: p };
}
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
const picked = new Map(); // workspace file -> shown repo folder

// The "## main...origin/main [ahead 1, behind 2]" line of git status -b.
function branchOf(line = "") {
  const text = line.replace(/^## (No commits yet on )?/, "");
  return {
    branch: text.split("...")[0].split(" [")[0],
    upstream: text.includes("...") && !text.includes("[gone]"),
    ahead: Number(/ahead (\d+)/.exec(text)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(text)?.[1] ?? 0),
  };
}
const dirOf = (path) => path.slice(0, path.lastIndexOf("/"));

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
  const repo = workspace ? picked.get(workspace) : null;
  const cwd = workspace ? (repo ? `${dirOf(workspace)}/${repo}` : null) : pick?.folder || pane?.cwd || f?.cwd || space?.folder;
  return { cwd, on, space: space?.id, workspace, paneCwd: workspace ? null : pick?.folder || pane?.cwd };
}
const key = () => JSON.stringify(location());
// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
// ---------- the commit graph (as VS Code's Source Control Graph) ----------
const LOG_FORMAT = "%H%x1f%P%x1f%D%x1f%an%x1f%ar%x1f%ad%x1f%s%x1e";
// Lanes for each commit row: the lines coming in from above, going out below, and the joins.
function layout(commits) {
  const lanes = [];
  let width = 1;
  const rows = commits.map((c) => {
    const before = lanes.slice();
    let col = lanes.indexOf(c.sha);
    if (col < 0) { col = lanes.indexOf(null); if (col < 0) { col = lanes.length; lanes.push(null); } }
    const merging = [];
    before.forEach((s, j) => { if (s === c.sha && j !== col) { merging.push(j); lanes[j] = null; } });
    const [first, ...rest] = c.parents;
    lanes[col] = first ?? null;
    const branching = [];
    for (const p of rest) {
      let j = lanes.indexOf(p);
      if (j < 0) { j = lanes.indexOf(null); if (j < 0) { j = lanes.length; lanes.push(null); } lanes[j] = p; }
      branching.push(j);
    }
    while (lanes.length && lanes.at(-1) == null) lanes.pop();
    const after = lanes.slice();
    width = Math.max(width, before.length, after.length, col + 1);
    return { ...c, col, before, after, merging, branching, fromAbove: before[col] === c.sha };
  });
  return { rows, width };
}

export default class Changes extends View {
  init(_props, cx) {
    this.files = []; this.message = ""; this.folded = {}; this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Message (Enter to commit)" });
    // The branch picker (click the branch in the header), as VS Code's Checkout to…
    this.branchInput = InputState.new({ placeholder: "Select a branch or type a new name" });
    this.branchInput.on("change", (_e, cx) => { this.branchFilter = this.branchInput.value(); cx.notify(); });
    this.branchInput.on("submit", (_e, cx) => { const first = this.branchRows()[0]; if (first) this.pickBranch(first, cx); });
    this.input.on("change", (_e, cx) => {
      const hadMessage = Boolean(this.message.trim());
      this.message = this.input.value();
      if (hadMessage !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.refresh(cx);
    // A pick in the Files panel's header changes the key: redraw to follow it.
    cx.timer.every(500, cx => { if (key() !== this.context?.key) cx.notify(); else this.refreshIfDue(cx); });
  }

  // Branch, ahead/behind and changed-file count of each workspace repo.
  scanRepos(cx) {
    const { workspace } = location();
    if (!workspace) return;
    this.scans ??= new Map();
    const scan = this.scans.get(workspace) ?? { repos: [], due: 0, running: false };
    this.scans.set(workspace, scan);
    if (scan.running || Date.now() < scan.due || (scan.due && window()?.active === false)) return;
    scan.running = true;
    cx.spawn(async cx => {
      try {
        const names = JSON.parse(await readTextFile(workspace)).folders.map(f => f.path);
        scan.repos = (await Promise.all(names.map(async name => {
          const r = await exec("git", [...READ, "status", "--porcelain=v1", "-b", "-z", "--no-renames", "--untracked-files=all"], { cwd: `${dirOf(workspace)}/${name}` }).catch(() => null);
          if (r?.code !== 0) return null;
          const [head, ...entries] = r.stdout.split("\0").filter(Boolean);
          return { name, ...branchOf(head), count: entries.length };
        }))).filter(Boolean);
        if (!picked.has(workspace) && scan.repos.length) picked.set(workspace, (scan.repos.find(r => r.count) ?? scan.repos[0]).name);
      } catch (e) { this.note = `Cannot read workspace: ${e}`; }
      finally {
        scan.running = false; scan.due = Date.now() + 30000; // every repo's git status: not too often
        const sig = JSON.stringify(scan.repos);
        if (sig !== scan.sig) { scan.sig = sig; cx.notify(); }
      }
    });
  }

  refreshIfDue(cx) {
    this.scanRepos(cx);
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading || this.busy) return;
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

  // One visit to a folder: results from an earlier visit to the same folder are stale too.
  current(context) {
    return this.context === context && key() === context.key;
  }

  refresh(cx, force = false) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.context?.watch?.pending?.cancel();
      this.context = { key: next, on, dirtyAt: 0 }; this.root = null; this.files = []; this.open = null; this.head = null; this.arming = null;
      this.message = ""; this.body = null; this.branches = null; this.input.set_value(""); this.error = null; this.note = null; this.closed = false; this.limited = false;
      this.loading = false;
    }
    // A load left behind in another folder (a slow git, a read that never ends) must not hold this one.
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading || this.busy) return;
    if (force || (context.catchUp && !context.dirtyAt)) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: force || visiting || context.catchUp,
      allowInactive: force || visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
        if (!this.current(context)) return;
        if (top.code !== 0) { this.root = null; this.files = []; this.open = null; this.error = "Not a git repository"; return; }
        const root = top.stdout.trim(), git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        this.watch(root, context, cx);
        const scan = await repoStatus(root, on, request, cx, () => this.context === context);
        if (!scan || !this.current(context)) return;
        const { status, started, pollAt, watchAt } = scan;
        context.lastStatus = started;
        context.pollAt = pollAt;
        context.watchAt = watchAt;
        // A failed scan still answers the edit that asked for it: retrying at once would spin.
        if (context.dirtyAt <= started) context.dirtyAt = 0;
        if (scan.error) throw scan.error;
        if (status.code !== 0) throw new Error(status.stderr);
        if (request.urgent && request.after > started) context.catchUp = true;
        const entries = status.stdout.split("\0").filter(Boolean), shown = entries.slice(0, 1000);
        const hasHead = (await git(["rev-parse", "--verify", "-q", "HEAD"])).code === 0;
        const head = await git(["status", "--porcelain=v1", "-b", "--untracked-files=no"]);
        const numstat = async (args) => {
          const result = await git(["diff", ...args, "--numstat", "-z", "--no-renames"]), stats = {};
          if (result.code !== 0) throw new Error(result.stderr);
          for (const entry of result.stdout.split("\0")) {
            const [a, d, ...parts] = entry.split("\t");
            if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" };
          }
          return stats;
        };
        const cached = await numstat(["--cached"]), tree = await numstat([]);
        const files = [];
        for (const entry of shown) {
          const xy = entry.slice(0, 2), path = entry.slice(3), fresh = xy === "??";
          const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
          const add = (staged, status, stats) => files.push({ key: `${staged ? "s" : "w"}:${path}`, path, staged, status, fresh, conflict, add: 0, del: 0, ...stats[path] });
          if (conflict) { add(false, "!", tree); continue; }
          if (fresh) { add(false, "U", tree); continue; }
          if (xy[0] !== " ") add(true, xy[0], cached);
          if (xy[1] !== " ") add(false, xy[1], tree);
        }
        if (!this.current(context)) return;
        this.root = root; this.on = on; this.hasHead = hasHead; this.files = files; this.head = branchOf(head.stdout.split("\n")[0]); this.limited = entries.length > 1000; this.error = null;
        if (hasHead) await this.loadGraph(root, on, git, context);
        else this.graph = null;
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  // Recent history: the current branch and its upstream (or every branch), newest first.
  async loadGraph(root, on, git, context) {
    const refs = await git(["rev-parse", "HEAD", ...(this.head?.upstream ? ["@{upstream}"] : [])]);
    const all = Boolean(this.graphAll);
    const sig = `${root}|${all}|${refs.stdout}|${all ? (await git(["for-each-ref", "--format=%(objectname)", "refs/heads", "refs/remotes", "refs/tags"])).stdout : ""}`;
    if (this.graph?.sig === sig) return;
    const r = await git(["log", "-n", String(this.graphLimit ?? 60), "--topo-order", "--date=format:%d %b %Y %H:%M", `--format=${LOG_FORMAT}`,
      ...(all ? ["--branches", "--remotes", "--tags", "HEAD"] : ["HEAD", ...(this.head?.upstream ? ["@{upstream}"] : [])])]);
    if (r.code !== 0 || !this.current(context)) return;
    const commits = r.stdout.split("\x1e").map((x) => x.replace(/^\n/, "")).filter(Boolean).map((x) => {
      const [sha, parents, refs, author, ago, date, subject] = x.split("\x1f");
      return { sha, parents: parents ? parents.split(" ") : [], refs: refs ? refs.split(", ") : [], author, ago, date, subject };
    });
    this.graph = { sig, root, ...layout(commits) };
    if (this.openCommit && !commits.some((c) => c.sha === this.openCommit)) { this.openCommit = null; this.commitFiles = null; }
  }

  toggleCommit(c, cx) {
    if (this.openCommit === c.sha) { this.openCommit = null; this.commitFiles = null; cx.notify(); return; }
    this.openCommit = c.sha; this.commitFiles = null;
    const root = this.root, on = this.on;
    cx.spawn(async (cx) => {
      const r = await exec("git", [...READ, "diff-tree", "--no-commit-id", "-r", "--root", "-m", "--first-parent", "--name-status", "-z", c.sha], { cwd: root, on });
      if (this.openCommit !== c.sha) return;
      const parts = r.code === 0 ? r.stdout.split("\0").filter(Boolean) : [];
      const files = [];
      for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: parts[i][0], path: parts[i + 1] });
      this.commitFiles = files;
      cx.notify();
    });
    cx.notify();
  }

  // One row of the graph: lines in and out of every lane, joins at the middle, a dot on the commit.
  graphCell(row, width, t) {
    const W = 12, H = 22, mid = H / 2;
    const colors = [t.accent, t.working, t.done, t.blocked, "#f48fb1", "#7fd4ff", "#c5a3ff", "#ffcc80"];
    const color = (j) => colors[j % colors.length];
    const x = (j) => j * W + W / 2;
    const els = [];
    const vline = (j, top, h) => els.push(div().absolute().left(x(j) - 1).top(top).w(2).h(h).bg(color(j)));
    const hline = (a, b, j) => els.push(div().absolute().left(Math.min(x(a), x(b)) - 1).top(mid - 1).w(Math.abs(x(a) - x(b)) + 2).h(2).bg(color(j)));
    row.before.forEach((s, j) => { if (s != null && (j !== row.col || row.fromAbove)) vline(j, 0, mid); });
    row.after.forEach((s, j) => { if (s != null) vline(j, mid, H - mid); });
    for (const j of row.merging) hline(j, row.col, j);
    for (const j of row.branching) hline(row.col, j, j);
    const merge = row.parents.length > 1, head = row.refs.some((r) => r.startsWith("HEAD"));
    els.push(div().absolute().left(x(row.col) - 4).top(mid - 4).size(8).rounded(4)
      .bg(merge ? t.input : color(row.col)).border_2().border_color(head ? t.foreground : color(row.col)));
    return div().relative().w(width * W + 4).h(H).flex_none().children(els);
  }

  refBadge(ref, t) {
    const head = ref.startsWith("HEAD -> "), name = ref.replace(/^HEAD -> /, "").replace(/^tag: /, "");
    const tag = ref.startsWith("tag: "), remote = !head && name.includes("/");
    const c = tag ? t.blocked : remote ? t.working : t.accent;
    return div().flex_none().max_w(110).truncate().px(5).h(16).flex().items_center().rounded(8).text_size(10)
      .border_1().border_color(c).text_color(head ? t.accent_foreground : c).when(head, (e) => e.bg(c))
      .child(`${tag ? "🏷 " : remote ? "☁ " : ""}${name}`);
  }

  graphList(t) {
    const g = this.graph;
    if (!g) return [div().px(12).py(6).text_size(11).text_color(t.dim).child(this.hasHead === false ? "No commits yet" : "…")];
    const out = [];
    for (const row of g.rows) {
      const open = this.openCommit === row.sha;
      const refs = row.refs.filter((r) => r !== "HEAD" && !r.endsWith("/HEAD"));
      out.push(h_flex().id(`commit-${row.sha}`).h(22).flex_none().pl(6).pr(8).gap(4).items_center().cursor_pointer()
        .when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
        .tooltip(`${row.sha.slice(0, 8)} · ${row.author} · ${row.date}\n${row.subject}`)
        .on_click((_e, cx) => this.toggleCommit(row, cx))
        .child(this.graphCell(row, g.width, t))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(row.parents.length > 1 ? t.dim : t.foreground).child(row.subject))
        .children(refs.slice(0, 2).map((r) => this.refBadge(r, t)))
        .child(div().flex_none().max_w(70).truncate().text_size(10.5).text_color(t.dim).child(row.ago.replace(/ ago$/, ""))));
      if (open) {
        out.push(div().pl(20 + g.width * 12).pr(8).py(2).flex_none().text_size(10.5).text_color(t.dim).truncate()
          .child(`${row.sha.slice(0, 8)} · ${row.author} · ${row.date}`));
        const files = this.commitFiles;
        if (!files) out.push(div().pl(20 + g.width * 12).py(2).text_size(11).text_color(t.dim).child("…"));
        else for (const f of files) {
          const parts = f.path.split("/"), name = parts.pop();
          const color = f.status === "A" ? t.ansi2 : f.status === "D" ? t.ansi1 : t.blocked;
          out.push(h_flex().id(`cf-${row.sha}-${f.path}`).h(22).flex_none().pl(14 + g.width * 12).pr(8).gap(6).items_center().cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); openInViewer({ root: this.root, path: f.path, on: this.on, kind: "commit", commit: row.sha }); })
            .child(div().max_w(160).min_w(0).truncate().text_size(12).when(f.status === "D", (e) => e.text_color(t.dim)).child(name))
            .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(parts.join("/")))
            .child(div().w(12).flex_none().text_center().text_size(11).text_color(color).child(f.status)));
        }
      }
    }
    if (g.rows.length >= (this.graphLimit ?? 60)) out.push(div().id("graph-more").px(12).py(4).flex_none().cursor_pointer().text_size(11).text_color(t.accent)
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.graphLimit = (this.graphLimit ?? 60) + 100; this.graph = null; this.refresh(cx, true); })
      .child("Load more…"));
    return out;
  }

  view(f, cx) {
    this.open = f.key; this.note = null;
    openInViewer({ root: this.root, path: f.path, on: this.on, kind: f.staged ? "staged" : "work", fresh: f.fresh });
    cx.notify();
  }

  // Runs git commands in the shown repo, one after another, then rescans.
  git(label, commands, cx, done) {
    if (!this.root || this.busy || this.loading || this.context?.key !== key()) return;
    const root = this.root, on = this.on, context = this.context;
    this.busy = label; this.note = null; this.arming = null;
    cx.spawn(async (cx) => {
      try {
        for (const args of commands) {
          const r = await exec("git", ["--literal-pathspecs", ...args], { cwd: root, on });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
        if (this.current(context)) done?.();
      } catch (e) { if (this.current(context)) this.note = `${label} failed: ${e}`; }
      finally {
        this.busy = null;
        for (const scan of this.scans?.values() ?? []) scan.due = 1;
        this.refresh(cx, true); cx.notify();
      }
    });
    cx.notify();
  }

  // ✨ Generate: Claude Code (claude -p, Haiku) writes the message from the diff that would be
  // committed (staged changes, else everything, as smart commit), in the style of recent commits.
  generate(cx) {
    if (!this.root || this.generating || !this.files.length) return;
    const root = this.root, on = this.on, context = this.context;
    const staged = this.files.some((f) => f.staged);
    const diff = staged ? "git diff --cached" : "git diff";
    const script = `( echo "Recent commits:"; git log -n 10 --format=%s 2>/dev/null; echo; echo "Changed files:"; ${diff} --stat;${staged ? "" : ` git ls-files --others --exclude-standard | sed 's/^/new file: /';`} echo; ${diff} | head -c 60000 ) | claude -p --model haiku "Write a git commit message for these changes. Match the style of the recent commits (prefixes such as feat:/fix:, language, casing). First line under 72 characters. Add a short body only if the change needs explaining. Reply with the message only: no quotes, no code fences, no preamble."`;
    this.generating = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/bin/zsh", ["-lic", script], { cwd: root, on, timeout: 120000 });
        // The message only: no fences, no trailers (Co-Authored-By, Signed-off-by, …).
        const text = r.stdout.replace(/^```[a-z]*\n?|```\s*$/g, "").split("\n")
          .filter((l) => !/^\s*(co-authored-by|signed-off-by|generated[- ]by)\b/i.test(l)).join("\n").trim();
        if (!this.current(context)) return;
        if (r.code !== 0 || !text) throw new Error((r.stderr || "no message").trim().split("\n").pop());
        const [subject, ...rest] = text.split("\n");
        this.body = rest.join("\n").trim() || null;
        this.input.set_value(subject.trim()); this.message = subject.trim();
      } catch (e) { if (this.current(context)) this.note = `Generate failed: ${e.message ?? e}`; }
      finally { this.generating = false; cx.notify(); }
    });
    cx.notify();
  }

  toggleBranches(cx) {
    if (this.branches) { this.branches = null; cx.notify(); return; }
    if (!this.root) return;
    this.branches = { list: null }; this.branchFilter = ""; this.branchInput.set_value("");
    this.branchInput.focus();
    const root = this.root, on = this.on, pick = this.branches;
    cx.spawn(async (cx) => {
      const r = await exec("git", [...READ, "for-each-ref", "--sort=-committerdate",
        "--format=%(refname)%09%(refname:short)%09%(committerdate:relative)%09%(subject)", "refs/heads", "refs/remotes"], { cwd: root, on });
      if (this.branches !== pick) return;
      const all = r.code === 0 ? r.stdout.split("\n").filter(Boolean).map((l) => {
        const [ref, name, when, subject] = l.split("\t");
        return { remote: ref.startsWith("refs/remotes/"), name, when, subject };
      }).filter((b) => !b.name.endsWith("/HEAD") && b.name !== "origin") : [];
      const local = new Set(all.filter((b) => !b.remote).map((b) => b.name));
      // A remote branch with a local one of the same name is the same choice.
      pick.list = all.filter((b) => !b.remote || !local.has(b.name.replace(/^[^/]+\//, "")));
      cx.notify();
    });
    cx.notify();
  }

  branchRows() {
    const list = this.branches?.list ?? [], q = (this.branchFilter ?? "").trim();
    const low = q.toLowerCase();
    const shown = list.filter((b) => !low || b.name.toLowerCase().includes(low));
    const exists = list.some((b) => b.name === q || b.name.replace(/^[^/]+\//, "") === q);
    const valid = q && !/[\s~^:?*\[\\]|\.\.|@\{|^[-/.]|[/.]$|\.lock$/.test(q);
    return [...(valid && !exists ? [{ create: true, name: q }] : []), ...shown];
  }

  // Checks out a branch: a remote one gets a local branch tracking it; a new name is created here.
  pickBranch(b, cx) {
    this.branches = null;
    const current = this.head?.branch;
    if (!b.create && b.name === current) { cx.notify(); return; }
    const local = b.remote ? b.name.replace(/^[^/]+\//, "") : b.name;
    const args = b.create ? ["checkout", "-b", b.name] : b.remote ? ["checkout", "-b", local, "--track", b.name] : ["checkout", b.name];
    this.graph = null;
    this.git(b.create ? "Create branch" : "Checkout", [args], cx);
  }

  branchPicker(t) {
    const rows = this.branches ? this.branchRows() : [];
    const current = this.head?.branch;
    const row = (b) => h_flex().id(`br-${b.create ? "+" : ""}${b.name}`).h(26).flex_none().px(10).gap(6).items_center().cursor_pointer()
      .hover((s) => s.bg(t.hover)).when(b.name === current && !b.create, (e) => e.bg(t.selected))
      .on_click((_e, cx) => this.pickBranch(b, cx))
      .child(div().w(14).flex_none().text_size(11).text_color(b.create ? t.accent : b.remote ? t.working : t.foreground)
        .child(b.create ? "+" : b.remote ? "☁" : b.name === current ? "✓" : "⎇"))
      .child(div().max_w(170).min_w(0).truncate().text_size(12).text_color(b.create ? t.accent : t.foreground)
        .child(b.create ? `Create branch "${b.name}"` : b.name))
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(b.create ? "from " + (current ?? "HEAD") : b.subject ?? ""))
      .when(!b.create, (e) => e.child(div().flex_none().text_size(10).text_color(t.dim).child((b.when ?? "").replace(/ ago$/, ""))));
    return v_flex().flex_none().border_b(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().h(30).mx(8).my(6).px(8).gap(6).items_center().rounded(4).border_1().border_color(t.accent).bg(t.input)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_key_down((e, cx) => { if (e.key === "escape") { this.branches = null; cx.stop_propagation(); cx.notify(); } })
        .child(div().text_size(12).text_color(t.dim).child("⎇"))
        .child(Input.new(this.branchInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
      .child(v_flex().id("branch-list").max_h(260).overflow_y_scroll().pb(4)
        .children(rows.slice(0, 150).map(row))
        .when(!this.branches?.list, (e) => e.child(div().px(10).py(4).text_size(11).text_color(t.dim).child("…")))
        .when(Boolean(this.branches?.list) && !rows.length, (e) => e.child(div().px(10).py(4).text_size(11).text_color(t.dim).child("No branches match"))));
  }

  // With nothing staged, commits everything, as VS Code's smart commit does.
  commit(cx) {
    const message = this.message.trim();
    if (!message || !this.files.length || this.files.some(f => f.conflict)) return;
    const all = !this.files.some(f => f.staged);
    const body = this.body;
    this.git("Commit", [...(all ? [["add", "-A"]] : []), ["commit", "-m", message, ...(body ? ["-m", body] : [])]], cx, () => { this.message = ""; this.body = null; this.input.set_value(""); });
  }

  stage(f, cx) { this.git("Stage", [["add", "-A", "--", f.path]], cx); }

  unstage(f, cx) { this.git("Unstage", [this.hasHead ? ["reset", "-q", "HEAD", "--", f.path] : ["rm", "-r", "--cached", "-q", "--", f.path]], cx); }

  // Throws work away, so the first click only arms the button.
  discard(f, cx) {
    if (this.arming !== f.key) { this.arming = f.key; this.note = `Click "Sure?" to discard changes in ${f.path}. This cannot be undone.`; cx.notify(); return; }
    this.git("Discard", [f.fresh ? ["clean", "-f", "--", f.path] : ["checkout", "--", f.path]], cx);
  }

  // Every unstaged change, as VS Code's Discard All Changes: tracked files go back to the index,
  // new files are deleted. Staged changes and conflicts stay. The first click only arms it.
  discardAll(cx) {
    const work = this.files.filter((f) => !f.staged && !f.conflict);
    if (!work.length) return;
    if (this.arming !== "*") {
      const fresh = work.filter((f) => f.fresh).length;
      this.arming = "*";
      this.note = `Click "Sure?" to discard ${work.length} change${work.length > 1 ? "s" : ""}${fresh ? `, deleting ${fresh} new file${fresh > 1 ? "s" : ""}` : ""}. This cannot be undone.`;
      cx.notify();
      return;
    }
    const tracked = work.filter((f) => !f.fresh).map((f) => f.path), fresh = work.filter((f) => f.fresh).map((f) => f.path);
    this.git("Discard", [...(tracked.length ? [["checkout", "--", ...tracked]] : []), ...(fresh.length ? [["clean", "-f", "--", ...fresh]] : [])], cx);
  }

  action(id, label, tip, onClick, t) {
    return div().id(id).h(20).min_w(20).px(4).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer().text_size(13).text_color(t.foreground)
      .hover((s) => s.bg(t.raised)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  section(id, title, count, actions, t) {
    return h_flex().id(`section-${id}`).h(26).flex_none().px(8).gap(6).items_center().cursor_pointer()
      .on_click((_e, cx) => { this.folded[id] = !this.folded[id]; cx.notify(); })
      .child(div().w(10).flex_none().text_size(10).child(this.folded[id] ? "›" : "⌄"))
      .child(div().flex_1().min_w(0).truncate().text_size(11).font_semibold().child(title))
      .children(actions)
      .child(div().px(6).rounded(8).bg(t.accent).text_color(t.accent_foreground).text_size(10).child(String(count)));
  }

  fileRow(f, t) {
    const parts = f.path.split("/"), name = parts.pop();
    const color = f.status === "A" || f.status === "U" ? t.ansi2 : f.status === "D" || f.status === "!" ? t.ansi1 : t.blocked;
    return h_flex().id(`change-${f.key}`).h(24).flex_none().pl(20).pr(8).gap(6).items_center().cursor_pointer().when(this.open === f.key, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.view(f, cx))
      .child(h_flex().flex_1().min_w(0).gap(6)
        .child(div().max_w(180).min_w(0).truncate().when(f.status === "D", (e) => e.text_color(t.dim)).child(name))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(parts.join("/"))))
      .when(!f.staged && !f.conflict, (e) => e.child(this.action(`discard-${f.key}`, this.arming === f.key ? "Sure?" : "↶", "Discard changes", (cx) => this.discard(f, cx), t)))
      .child(f.staged
        ? this.action(`unstage-${f.key}`, "−", "Unstage", (cx) => this.unstage(f, cx), t)
        : this.action(`stage-${f.key}`, "+", f.conflict ? "Stage (mark resolved)" : "Stage", (cx) => this.stage(f, cx), t))
      .child(div().w(12).flex_none().text_center().text_size(11).text_color(color).child(f.status));
  }

  repoList(t) {
    const { workspace } = location();
    if (!workspace) return div().flex_none();
    const repos = this.scans?.get(workspace)?.repos ?? [], current = picked.get(workspace);
    const shown = this.allRepos ? repos : repos.filter(r => r.count || r.ahead || r.behind || r.name === current);
    return v_flex().flex_none().border_b(1).border_color(t.border)
      .child(this.section("repos", "REPOSITORIES", repos.length, [
        this.action("repos-all", this.allRepos ? "Changed" : "All", this.allRepos ? "Show changed repositories only" : "Show all repositories", (cx) => { this.allRepos = !this.allRepos; cx.notify(); }, t),
      ], t))
      .when(!this.folded.repos, (e) => e.child(v_flex().id("repo-list").max_h(124).overflow_y_scroll().children(shown.map(r => {
        const on = r.name === current;
        return h_flex().id(`repo-${r.name}`).h(24).flex_none().pl(20).pr(8).gap(6).items_center().cursor_pointer()
          .bg(on ? t.accent : t.input).text_color(on ? t.accent_foreground : t.foreground)
          .on_click((_e, cx) => { if (this.busy) return; picked.set(workspace, r.name); cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().child(r.name))
          .child(div().max_w(120).truncate().text_size(11).child(r.branch))
          .when(r.behind > 0, (e) => e.child(div().text_size(11).child(`↓${r.behind}`)))
          .when(r.ahead > 0, (e) => e.child(div().text_size(11).child(`↑${r.ahead}`)))
          .child(div().w(22).flex_none().text_right().text_size(11).child(r.count ? String(r.count) : ""));
      }))));
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    this.scanRepos(cx);
    this.folded ??= {};
    const t = theme(), head = this.head;
    const staged = this.files.filter(f => f.staged), unstaged = this.files.filter(f => !f.staged);
    const enabled = Boolean(this.message.trim() && this.files.length && !this.files.some(f => f.conflict) && this.root && !this.busy && !this.loading);
    const label = this.busy ? `${this.busy}…` : staged.length || !this.files.length ? "✓ Commit" : "✓ Commit All";
    return v_flex().id("changes").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.input).border_1().border_color(t.border).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && this.typing) { this.typing = false; this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      })
      .child(h_flex().h(34).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().font_semibold().child("Source Control"))
        .when(Boolean(head), (e) => e.child(h_flex().id("branch").max_w(150).px(5).h(20).gap(3).items_center().rounded(4).cursor_pointer()
          .text_size(11).text_color(this.branches ? t.accent : t.muted).hover((s) => s.bg(t.raised).text_color(t.foreground))
          .tooltip("Checkout to… (pindah branch)")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); this.toggleBranches(cx); })
          .child(div().flex_none().child("⎇"))
          .child(div().min_w(0).truncate().child(head?.branch ?? ""))
          .child(div().flex_none().text_size(9).child("▾"))))
        .when(Boolean(head?.upstream), (e) => e.child(this.action("pull", `↓${head.behind || ""}`, "Pull (fast-forward only)", (cx) => this.git("Pull", [["pull", "--ff-only"]], cx), t)))
        .when(Boolean(head), (e) => e.child(this.action("push", head?.upstream ? `↑${head.ahead || ""}` : "Publish", head?.upstream ? "Push" : "Publish branch to origin", (cx) => this.git("Push", [head.upstream ? ["push"] : ["push", "-u", "origin", "HEAD"]], cx), t)))
        .child(this.action("refresh", "↻", "Refresh", (cx) => { for (const scan of this.scans?.values() ?? []) scan.due = 1; this.refresh(cx, true); this.scanRepos(cx); }, t)))
      .when(Boolean(this.branches), (e) => e.child(this.branchPicker(t)))
      .child(this.repoList(t))
      .child(v_flex().flex_none().p(8).gap(6)
        .child(div().id("commit-message").h(28).px(8).flex().items_center().border_1().border_color(this.typing ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).flex_1().h_full().text_size(12).text_color(t.foreground))
          .child(this.action("generate", this.generating ? "…" : "✨", this.generating ? "Generating…" : "Generate commit message (Claude)", (cx) => this.generate(cx), t)))
        .when(Boolean(this.body), (e) => e.child(h_flex().id("commit-body").gap(6).items_start().px(8).py(4).rounded(4).bg(t.raised).text_size(11).text_color(t.dim)
          .tooltip(this.body ?? "")
          .child(div().flex_1().min_w(0).max_h(46).overflow_hidden().whitespace_normal().child(this.body ?? ""))
          .child(this.action("drop-body", "✕", "Drop the body (commit the first line only)", (cx) => { this.body = null; cx.notify(); }, t))))
        .child(div().id("commit").h(26).flex().items_center().justify_center().bg(enabled ? t.accent : t.raised).text_color(enabled ? t.accent_foreground : t.dim).text_size(12).when(enabled, (e) => e.cursor_pointer()).on_click((_e, cx) => this.commit(cx)).child(label)))
      .when(Boolean(this.note), (e) => e.child(div().px(10).pb(6).flex_none().text_size(11).text_color(t.ansi1).child(this.note)))
      .child(v_flex().id("changes-list").when(this.folded.graph || !this.root, (e) => e.flex_1()).when(!this.folded.graph && Boolean(this.root), (e) => e.flex_shrink_0().max_h(this.files.length ? 220 : 60)).min_h(30).overflow_y_scroll()
        .when(staged.length > 0, (e) => e.child(this.section("staged", "STAGED CHANGES", staged.length, [this.action("unstage-all", "−", "Unstage all", (cx) => this.git("Unstage", [this.hasHead ? ["reset", "-q"] : ["rm", "-r", "--cached", "-q", "--", "."]], cx), t)], t))
          .children(this.folded.staged ? [] : staged.map(f => this.fileRow(f, t))))
        .when(unstaged.length > 0, (e) => e.child(this.section("work", "CHANGES", unstaged.length, [this.action("discard-all", this.arming === "*" ? "Sure?" : "↶", "Discard all changes", (cx) => this.discardAll(cx), t), this.action("stage-all", "+", "Stage all", (cx) => this.git("Stage", [["add", "-A"]], cx), t)], t))
          .children(this.folded.work ? [] : unstaged.map(f => this.fileRow(f, t))))
        .when(!this.files.length, (e) => e.child(div().p(10).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading changes…" : this.root ? "No changes" : "No folder"))))
        .when(this.limited, (e) => e.child(div().px(12).py(4).text_size(11).text_color(t.dim).child("Showing the first 1,000 changed files"))))
      .when(Boolean(this.root), (e) => e.child(div().flex_none().border_t(1).border_color(t.border)
        .child(this.section("graph", "GRAPH", this.graph?.rows.length ?? 0, [
          this.action("graph-all", this.graphAll ? "All" : "Auto", this.graphAll ? "Showing all branches (click: current branch only)" : "Showing the current branch and its upstream (click: all branches)",
            (cx) => { this.graphAll = !this.graphAll; this.graph = null; this.refresh(cx, true); }, t),
          this.action("fetch", "⇣", "Fetch", (cx) => this.git("Fetch", [["fetch", "--prune"]], cx), t),
        ], t))))
      .when(Boolean(this.root) && !this.folded.graph, (e) => e.child(v_flex().id("graph-list").flex_1().min_h(80).overflow_y_scroll().children(this.graphList(t))));
  }
}
