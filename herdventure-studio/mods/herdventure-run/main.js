// Run and Debug: launch configurations (.vscode/launch.json), package scripts and
// artisan of the projects in the space's workspace. Each run is a core terminal in
// its own tab; Flutter runs take hot reload and restart. No breakpoints.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, focused, exec, hc, readTextFile, terminals, run, theme, checking, home, shared, setShared, appHome } from "herdr";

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
const SCRIPTS = ["dev", "start", "start-server", "start:dev", "storybook"];
const dirOf = (path) => path.slice(0, path.lastIndexOf("/"));
const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const read = (path) => readTextFile(path).catch(() => null);
// launch.json allows comments and trailing commas.
const jsonc = (text) => JSON.parse(text.replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (_m, s) => s ?? "").replace(/,(\s*[}\]])/g, "$1"));

async function project(name, path) {
  const configs = [], notes = [];
  const launch = await read(`${path}/.vscode/launch.json`);
  if (launch) try {
    for (const c of jsonc(launch).configurations ?? []) {
      if (c.type !== "dart" || c.request !== "launch") continue;
      const args = [...(c.program ? ["-t", c.program] : []), ...(c.flutterMode && c.flutterMode !== "debug" ? [`--${c.flutterMode}`] : []), ...(c.toolArgs ?? []), ...(c.args ?? [])];
      configs.push({ name: c.name, flutter: true, args });
    }
  } catch (e) { notes.push(`launch.json: ${e}`); }
  const pubspec = await read(`${path}/pubspec.yaml`);
  if (!configs.length && pubspec && await read(`${path}/lib/main.dart`)) configs.push({ name: "flutter run", flutter: true, args: [] });
  let sdk = "flutter";
  if (configs.some(c => c.flutter)) {
    const version = await read(`${path}/.fvmrc`).then(t => t && jsonc(t).flutter).catch(() => null);
    const found = await exec("sh", ["-c", 'for f in "$1/.fvm/flutter_sdk/bin/flutter" "$HOME/fvm/versions/$2/bin/flutter"; do [ -x "$f" ] && { printf %s "$f"; break; }; done', "sdk", path, version ?? "-"]);
    if (found.stdout) sdk = found.stdout;
    else if (version) notes.push(`FVM ${version} not found, uses flutter from PATH`);
  }
  const pkg = await read(`${path}/package.json`);
  if (pkg) try {
    const scripts = jsonc(pkg).scripts ?? {};
    const lock = await exec("sh", ["-c", "if [ -f pnpm-lock.yaml ]; then printf pnpm; elif [ -f yarn.lock ]; then printf yarn; else printf npm; fi"], { cwd: path });
    for (const s of SCRIPTS) if (scripts[s]) configs.push({ name: `${lock.stdout} run ${s}`, command: `${lock.stdout} run ${quote(s)}` });
  } catch (e) { notes.push(`package.json: ${e}`); }
  if (await read(`${path}/artisan`)) configs.push({ name: "php artisan serve", command: "php artisan serve" });
  return configs.length ? { name, path, sdk, configs, notes } : null;
}

export default class Run extends View {
  init(_props, cx) {
    this.lists = new Map(); this.open = {}; this.devices = null;
    if (checking()) return;
    this.loadDevices(cx);
    // Redraw only when what it shows changes: the shown folder or the running configurations.
    cx.timer.every(1000, cx => {
      const sig = `${this.source().id}|${this.running().map(t => `${t.address}${t.state}${t.labels?.winrun}`).join()}`;
      if (sig !== this.sig) { this.sig = sig; cx.notify(); }
    });
  }

  // The picked device is shared with the status bar's device picker (herdventure-hud "devices").
  get device() { return shared("run.device") ?? localStorage.getItem("device"); }
  set device(id) {
    if (id) localStorage.setItem("device", id); else localStorage.removeItem("device");
    setShared("run.device", id ?? null);
  }

  source() {
    const space = spaces().find(s => s.active), f = focused();
    const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
    if (!space || space.machine) return { space, id: null };
    const pick = chosen(space);
    const workspace = pick ? pick.workspace ?? null : workspaceOf(space.name, space.folder || pane?.cwd);
    return { space, workspace, id: workspace ?? pick?.folder ?? pane?.cwd ?? space.folder };
  }

  load(cx, force) {
    const { workspace, id } = this.source();
    if (!id || (this.lists.has(id) && !force)) return;
    const list = { projects: null, error: null };
    this.lists.set(id, list);
    cx.spawn(async cx => {
      try {
        const folders = workspace
          ? jsonc(await readTextFile(workspace)).folders.map(f => [f.path, `${dirOf(workspace)}/${f.path}`])
          : [[id.split("/").pop(), id]];
        list.projects = (await Promise.all(folders.map(([n, p]) => project(n, p)))).filter(Boolean);
      } catch (e) { list.error = String(e); }
      cx.notify();
    });
  }

  loadDevices(cx) {
    if (this.scanning) return;
    this.scanning = true;
    cx.spawn(async cx => {
      try {
        const r = await exec("/bin/zsh", ["-lic", "flutter devices --machine"], { timeout: 60000 });
        this.devices = JSON.parse(r.stdout.slice(r.stdout.search(/^\[/m))).filter(d => d.isSupported);
        if (!this.devices.some(d => d.id === this.device)) this.device = this.devices[0]?.id ?? null;
        setShared("run.devices", { list: this.devices, at: Date.now() });
        this.note = null;
      } catch (e) { this.note = `Cannot list devices: ${e}`; this.devices = []; }
      finally { this.scanning = false; cx.notify(); }
    });
  }

  running() {
    return terminals().filter(t => t.labels?.winrun && t.state === "live");
  }

  start(p, c, cx) {
    const { space } = this.source();
    const id = `${p.path}::${c.name}`;
    if (this.starting || this.running().some(t => t.labels.winrun === id && !t.labels["winrun.done"])) return;
    if (c.flutter && !this.device) { this.note = "Pick a device first"; cx.notify(); return; }
    const command = c.flutter ? [p.sdk, "run", "-d", this.device, ...c.args].map(quote).join(" ") : c.command;
    // The shell stays after the program ends, so its errors stay readable.
    const script = `${command}; hc label "$HC_TERMINAL_ID" winrun.done=1 >/dev/null 2>&1; exec /bin/zsh -il`;
    this.starting = true; this.note = null;
    cx.spawn(async cx => {
      try {
        const r = await hc(["run", "--bg", "--no-parent", "--cwd", p.path, "--label", `herdr.space=${space.id}`, "--label", `winrun=${id}`, "--label", `winrun.flutter=${c.flutter ? 1 : 0}`, "--", "/bin/zsh", "-lic", script]);
        if (r.code !== 0) throw new Error(r.stderr || r.stdout);
      } catch (e) { this.note = `Run failed: ${e}`; }
      finally { this.starting = false; cx.notify(); }
    });
    cx.notify();
  }

  // hc keys takes key names, which ignore case: "R" is the r key (hot reload). Restart is shift+r.
  key(t, name, cx) {
    cx.spawn(async cx => {
      const r = await hc(["keys", t.address, name]);
      if (r.code !== 0) { this.note = r.stderr || r.stdout; cx.notify(); }
    });
  }

  button(id, label, tip, act, t) {
    return div().id(id).h(20).min_w(22).px(5).flex_none().flex().items_center().justify_center().border_1().border_color(t.border).bg(t.surface).cursor_pointer().text_size(11).text_color(t.foreground)
      .hover(s => s.bg(t.raised)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(label);
  }

  heading(text, t) {
    return div().h(24).flex_none().px(8).flex().items_center().text_size(11).font_semibold().text_color(t.foreground).child(text);
  }

  render(cx) {
    this.load(cx);
    const t = theme(), { id } = this.source(), list = this.lists.get(id), live = this.running();
    const projects = list?.projects ?? [];
    const flutter = projects.some(p => p.configs.some(c => c.flutter));
    const session = (s) => {
      const [path, name] = s.labels.winrun.split("::"), done = Boolean(s.labels["winrun.done"]);
      return v_flex().flex_none().px(8).py(3).gap(3)
        .child(div().truncate().text_size(12).child(`${done ? "○" : "●"} ${path.split("/").pop()} · ${name}${done ? " (ended)" : ""}`))
        .child(h_flex().gap(4)
          .when(!done && s.labels["winrun.flutter"] === "1", el => el
            .child(this.button(`reload-${s.address}`, "Hot Reload", "Hot reload (r)", cx => this.key(s, "r", cx), t))
            .child(this.button(`restart-${s.address}`, "Restart", "Hot restart (R)", cx => this.key(s, "shift+r", cx), t)))
          .child(this.button(`show-${s.address}`, "Terminal", "Show its terminal", () => run("terminal.show", { terminal: s.address }), t))
          .child(this.button(`stop-${s.address}`, done ? "Close" : "Stop", "End and close its terminal", () => run("terminal.kill", { terminal: s.address }), t)));
    };
    return v_flex().id("run").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.input).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(34).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().font_semibold().child("Run and Debug"))
        .child(this.button("run-refresh", this.scanning ? "…" : "↻", "Reload configurations and devices", cx => { this.load(cx, true); this.loadDevices(cx); cx.notify(); }, t)))
      .when(flutter, el => el.child(h_flex().flex_none().flex_wrap().p(6).gap(4).border_b(1).border_color(t.border)
        .children((shared("run.devices")?.list ?? this.devices ?? []).map(d => {
          const on = d.id === this.device;
          return div().id(`device-${d.id}`).px(7).h(20).max_w(150).flex().items_center().border_1().border_color(t.border).cursor_pointer().text_size(11)
            .bg(on ? t.accent : t.input).text_color(on ? t.accent_foreground : t.foreground).tooltip(`${d.targetPlatform} · ${d.sdk}`)
            .on_click((_e, cx) => { this.device = d.id; cx.notify(); })
            .child(div().truncate().child(d.name));
        }))
        .when(!(shared("run.devices")?.list ?? this.devices)?.length, e => e.child(div().text_size(11).text_color(t.dim).child(this.scanning ? "Looking for devices…" : "No devices")))))
      .when(Boolean(this.note), el => el.child(div().flex_none().px(8).py(3).text_size(11).text_color(t.ansi1).child(this.note)))
      .child(v_flex().id("run-list").flex_1().min_h(0).overflow_y_scroll()
        .when(live.length > 0, el => el.child(this.heading("RUNNING", t)).children(live.map(session)))
        .child(this.heading("CONFIGURATIONS", t))
        .children(projects.map(p => v_flex().flex_none()
          .child(h_flex().id(`project-${p.name}`).h(24).px(8).gap(6).items_center().cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { this.open[p.path] = !this.open[p.path]; cx.notify(); })
            .child(div().w(10).text_size(10).child(this.open[p.path] ? "⌄" : "›"))
            .child(div().flex_1().min_w(0).truncate().child(p.name)))
          .children(!this.open[p.path] ? [] : [
            ...p.notes.map(n => div().pl(24).pr(8).text_size(11).text_color(t.blocked).child(n)),
            ...p.configs.map(c => h_flex().h(24).pl(24).pr(8).gap(6).items_center()
              .child(this.button(`start-${p.name}-${c.name}`, "▶", `Run ${c.name}`, cx => this.start(p, c, cx), t))
              .child(div().flex_1().min_w(0).truncate().text_size(12).child(c.name))),
          ])))
        .when(!projects.length, el => el.child(div().p(10).text_size(12).text_color(t.dim).child(list?.error ?? (list && !list.projects ? "Reading projects…" : "Nothing to run here")))));
  }
}
