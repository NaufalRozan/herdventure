// MMORPG layout chrome, one mod with a role per place (props.role):
//   zones     - title bar: the game logo, spaces as zones on a world map, the clock
//   hotbar    - bottom action bar: the shown space's tabs as skill slots, + to recruit
//   frame     - a pane's banner (the layout's pane header)
//   sidetabs  - Inventory (Files) / Skills (Run and Debug) tabs over the side stack

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, panes, agents, run, theme, props, layout, openOverlay, closeOverlay, home, window, exec, shared, setShared, checking } from "herdr";

const HEAD = "Luminari";
// English, or Indonesian while the Herdventure's EN / ID button says so (shared "herdventure.lang").
const ID = {
  "New space": "Space baru", "New tab": "Tab baru", "waiting": "menunggu", "working": "bekerja",
  "Island": "Pulau", "Right panel": "Panel kanan", "Looking for devices…": "Mencari device…",
  "Pick a device": "Pilih device", "Device for flutter run": "Device untuk flutter run", "Reload": "Muat ulang",
  "Couldn't read the devices": "Gagal membaca device", "No devices": "Tidak ada device", "Start": "Jalankan",
  "Split right": "Split kanan", "Split down": "Split bawah", "Restore": "Kecilkan", "Zoom": "Perbesar", "Close": "Tutup",
};
// Pulses only at the island's "Quality: high": a running loop repaints the whole window all the time.
const smooth = () => shared("herdventure.perf") === "high";
const L = (s) => (shared("herdventure.lang") === "id" ? ID[s] ?? s : s);
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const GLYPH = { blocked: "!", done: "✔", working: "⚒", idle: "☾" };

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}


// ---------- Flutter devices (shared with herdventure-run: shared "run.devices", "run.device") ----------
const PLATFORM = (d) => d.targetPlatform?.startsWith("ios") ? (d.emulator ? "ios simulator" : "ios")
  : d.targetPlatform?.startsWith("android") ? (d.emulator ? "android emulator" : "android")
  : d.targetPlatform === "darwin" ? "macos" : d.targetPlatform?.startsWith("web") ? "web" : d.targetPlatform ?? "";
const DEVICE_ICON = (d) => d.targetPlatform?.startsWith("ios") || d.targetPlatform?.startsWith("android") ? "📱"
  : d.targetPlatform?.startsWith("web") ? "🌐" : "💻";
const pickedDevice = () => shared("run.device") ?? localStorage.getItem("device");
function pickDevice(id) { localStorage.setItem("device", id); setShared("run.device", id); }
const devScan = globalThis[Symbol.for("herdventure-hud.devscan")] ??= { running: false };
async function scanDevices() {
  if (devScan.running) return;
  devScan.running = true;
  try {
    const r = await exec("/bin/zsh", ["-lic", "flutter devices --machine"], { timeout: 60000 });
    const list = JSON.parse(r.stdout.slice(r.stdout.search(/^\[/m))).filter((d) => d.isSupported);
    setShared("run.devices", { list, at: Date.now() });
    if (!list.some((d) => d.id === pickedDevice()) && list[0]) pickDevice(list[0].id);
  } catch (e) { setShared("run.devices", { list: shared("run.devices")?.list ?? [], at: Date.now(), error: String(e) }); }
  finally { devScan.running = false; }
}
async function listEmulators() {
  const r = await exec("/bin/zsh", ["-lic", "flutter emulators"], { timeout: 60000 });
  return r.stdout.split("\n").filter((l) => l.includes(" • ") && !/^Id\s+•/.test(l.trim()))
    .map((l) => l.split(" • ").map((x) => x.trim())).filter((p) => p.length >= 3).map(([id, name, , platform]) => ({ id, name, platform }));
}

const stop = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function gem(t, status, size = 8) {
  const c = t[status] ?? t.dim;
  return div().size(size).flex_none().rounded(2).bg(c).border_1().border_color(t.input)
    .when(status === "blocked" && smooth(), (el) => el.loop("opacity", { from: 0.35, to: 1, period: 800 }));
}

function hudButton(t, id, label, tip, act) {
  return stop(div().id(id).h(26).min_w(26).px(7).flex().items_center().justify_center().rounded(4).cursor_pointer()
    .bg(t.surface).border_1().border_color(t.border).text_size(12.5).text_color(t.muted)
    .hover((s) => s.border_color(t.accent).text_color(t.accent))
    .tooltip(tip)
    .on_click((_e, cx) => { cx.stop_propagation(); act(); })
    .child(label));
}

function clock(d) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default class Hud extends View {
  init(_p, cx) {
    if (props()?.role !== "zones" && props()?.role !== "hotbar") return;
    // The hotbar rescans devices after an emulator was started from the picker.
    if (props()?.role === "hotbar") cx.timer.every(5000, (cx) => {
      const due = devScan.rescanAt ?? [];
      if (due.length && Date.now() >= due[0]) { due.shift(); cx.spawn(async (cx) => { await scanDevices(); cx.notify(); }); }
    });
    this.now = new Date();
    cx.timer.after(60000 - (Date.now() % 60000) + 50, (cx) => {
      this.now = new Date();
      cx.notify();
      cx.timer.every(60000, (cx) => { this.now = new Date(); cx.notify(); });
    });
  }

  zones(t) {
    const mac = window()?.platform === "macos";
    return h_flex().size_full().pl(mac ? 84 : 12).pr(10).gap(10).items_center()
      .bg(t.chrome).border_b_2().border_color(t.border)
      .child(h_flex().gap(6).items_center().flex_none()
        .child(div().text_size(16).text_color(t.accent).child("⚜"))
        .child(div().font_semibold().text_size(17).text_color(t.accent).child("Herdventure")))
      .child(div().w(1).h(20).bg(t.border))
      .child(h_flex().id("zones").flex_1().min_w(0).gap(6).items_center().overflow_x_scroll()
        .children(spaces().map((s, i) => stop(h_flex().id(`zone-${s.id}`).h(26).px(10).gap(6).flex_none().items_center().rounded(4).cursor_pointer()
          .bg(s.active ? t.selected : t.surface).border_1().border_color(s.active ? t.accent : t.border)
          .hover((el) => el.border_color(t.accent))
          .tooltip(`ctrl-${i + 1}${s.branch ? ` · ⎇ ${s.branch}` : ""}`)
          .on_click(() => run("space.select", { id: s.id }))
          .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "space", target: { id: s.id } } }); })
          .child(div().text_size(12).text_color(s.active ? t.accent : t.dim).child(s.machine ? "⛰" : "🏰"))
          .child(div().text_size(12.5).text_color(s.active ? t.foreground : t.muted).child(s.name))
          .when(Boolean(s.status) && s.status !== "idle", (el) => el.child(gem(t, s.status, 7))))))
        .child(hudButton(t, "zone-new", "+", L("New space"), () => run("space.new"))))
      .child(hudButton(t, "hud-palette", "☰", "Command palette", () => run("app.palette")))
      .child(hudButton(t, "hud-settings", "⚙", "Settings", () => run("app.settings")))
      .child(div().flex_none().px(8).h(26).flex().items_center().rounded(4).bg(t.input).border_1().border_color(t.border)
        .text_size(12).text_color(t.accent).child(`☀ ${clock(this.now)}`));
  }

  hotbar(t) {
    const space = spaces().find((s) => s.active);
    const all = panes();
    const list = agents();
    const tabs = (space?.tabs ?? []).filter((x) => !x.settled || x.active);
    const lead = (tab) => {
      const mine = all.filter((p) => p.tab === tab.id && p.terminal);
      return mine.find((p) => p.program?.agent) ?? mine.find((p) => p.focused) ?? mine[0];
    };
    const slot = (tab) => {
      const l = lead(tab);
      const name = tab.named ? tab.name : l?.program?.name || (l?.cwd ? folder(l.cwd) : "") || tab.name;
      const st = tab.status;
      return stop(h_flex().id(`slot-${tab.id}`).h(36).pl(3).pr(10).gap(8).flex_none().items_center().rounded(4).cursor_pointer()
        .bg(tab.active ? t.selected : t.surface).border_2().border_color(st === "blocked" ? t.blocked : tab.active ? t.accent : t.border)
        .hover((el) => el.border_color(t.accent))
        .on_click(() => run("tab.select", { id: tab.id }))
        .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); run("tab.close", { id: tab.id }); })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: tab.id, space: space.id } } }); })
        .child(div().relative().size(28).flex_none().rounded(3).bg(t.input).border_1().border_color(t.border).flex().items_center().justify_center()
          .child(icon(l?.program, 18, t.foreground) ?? div().text_size(13).text_color(t.muted).child("⌨"))
          .child(div().absolute().left(2).top(0).text_size(9).text_color(t.accent).child(String(tab.index)))
          .when(st === "working", (el) => el.child(div().absolute().left(0).bottom(0).h(2).w_full().bg(t.working))))  // a still bar: a moving one redraws the window all the time
        .child(div().max_w(160).truncate().text_size(12).text_color(tab.active ? t.foreground : t.muted).child(name))
        .when(Boolean(st), (el) => el.child(div().text_size(11).text_color(t[st] ?? t.dim).child(GLYPH[st] ?? ""))));
    };
    const blocked = list.filter((a) => a.status === "blocked").length;
    const working = list.filter((a) => a.status === "working").length;
    return h_flex().size_full().px(10).gap(6).items_center().bg(t.chrome).border_t_2().border_color(t.border)
      .child(div().flex_none().font_semibold().text_size(13).text_color(t.accent).child(space?.name ?? ""))
      .when(Boolean(space?.branch), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`⎇ ${space.branch}`)))
      .child(div().w(1).h(24).mx(4).bg(t.border))
      .child(h_flex().id("hotbar").flex_1().min_w(0).gap(6).items_center().overflow_x_scroll()
        .children(tabs.map(slot))
        .child(stop(div().id("slot-new").size(36).flex_none().rounded(4).cursor_pointer().flex().items_center().justify_center()
          .bg(t.surface).border_2().border_color(t.border).text_size(18).text_color(t.dim)
          .hover((el) => el.border_color(t.accent).text_color(t.accent))
          .tooltip(L("New tab"))
          .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))
          .child("+"))))
      .when(blocked > 0, (el) => el.child(div().flex_none().px(8).h(24).flex().items_center().rounded(4).bg(t.surface).border_1().border_color(t.blocked)
        .text_size(11.5).text_color(t.blocked).when(smooth(), (e) => e.loop("opacity", { from: 0.55, to: 1, period: 900 })).child(`! ${blocked} ${L("waiting")}`)))
      .when(working > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.working).child(`⚒ ${working} ${L("working")}`)))
      .child(this.deviceChip(t))
      .children((props()?.toggles ?? [["realm", "🌍", "Island"], ["side", "🎒", "Right panel"], ["party", "⚔", "Party"]])
        .map(([id, glyph, tip]) => hudButton(t, `hud-${id}`, glyph, L(tip), () => run("layout.toggle", { id }))));
  }

  // The status bar's device, as VS Code's Flutter device picker: click to choose another.
  deviceChip(t) {
    const info = shared("run.devices");
    if (!info && !checking()) scanDevices();
    const d = info?.list?.find((x) => x.id === pickedDevice());
    const label = d ? `${d.name} (${PLATFORM(d)})` : devScan.running && !info ? L("Looking for devices…") : L("Pick a device");
    return stop(h_flex().id("device-chip").h(26).max_w(240).px(8).gap(6).flex_none().items_center().rounded(4).cursor_pointer()
      .bg(t.surface).border_1().border_color(t.border).text_size(11.5).text_color(d ? t.foreground : t.dim)
      .hover((s) => s.border_color(t.accent))
      .tooltip(L("Device for flutter run"))
      .on_click((e, cx) => {
        cx.stop_propagation();
        openOverlay({ mod: "herdventure-hud", kind: "popup", width: 340, height: 300, props: { role: "devices" } });
      })
      .child(div().flex_none().text_size(12).child(d ? DEVICE_ICON(d) : "📱"))
      .child(div().min_w(0).truncate().child(label)));
  }

  // The device popup: connected devices, then emulators and simulators to start.
  devices(t, cx) {
    const info = shared("run.devices"), picked = pickedDevice();
    if (!this.emuLoaded && !checking()) {
      this.emuLoaded = true;
      cx.spawn(async (cx) => { try { this.emulators = await listEmulators(); } catch { this.emulators = []; } cx.notify(); });
    }
    const close = () => closeOverlay(props().overlay);
    const row = (id, icon, name, sub, on, act) => h_flex().id(id).h(30).flex_none().px(10).gap(8).items_center().rounded(5).cursor_pointer()
      .when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { act(cx); })
      .child(div().w(16).flex_none().text_size(13).child(icon))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(name))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(sub))
      .when(on, (e) => e.child(div().flex_none().text_size(12).text_color(t.accent).child("✓")));
    const live = info?.list ?? [];
    const running = new Set(live.map((d) => d.emulatorId).filter(Boolean));
    const emus = (this.emulators ?? []).filter((e) => !running.has(e.id) && !live.some((d) => d.emulator && d.name === e.name));
    return v_flex().size_full().p(8).gap(2).bg(t.popover ?? t.chrome).text_color(t.foreground)
      .child(h_flex().h(26).px(6).items_center()
        .child(div().flex_1().font_semibold().text_size(13).child(L("Pick a device")))
        .child(div().id("dev-refresh").px(6).rounded(4).cursor_pointer().text_size(13).text_color(t.dim).hover((s) => s.text_color(t.accent))
          .tooltip(L("Reload")).on_click((_e, cx) => { this.emuLoaded = false; cx.spawn(async (cx) => { await scanDevices(); cx.notify(); }); cx.notify(); })
          .child(devScan.running ? "…" : "↻")))
      .child(v_flex().id("dev-list").flex_1().min_h(0).overflow_y_scroll().gap(1)
        .children(live.map((d) => row(`dev-${d.id}`, DEVICE_ICON(d), d.name, PLATFORM(d), d.id === picked, () => { pickDevice(d.id); close(); })))
        .when(!live.length, (e) => e.child(div().px(10).py(6).text_size(12).text_color(t.dim).child(devScan.running ? L("Looking for devices…") : info?.error ? L("Couldn't read the devices") : L("No devices"))))
        .when(emus.length > 0, (e) => e.child(div().px(10).pt(8).pb(2).text_size(10.5).text_color(t.dim).child("EMULATOR & SIMULATOR")))
        .children(emus.map((m) => row(`emu-${m.id}`, "▶", `${L("Start")} ${m.name}`, m.platform ?? "", false, () => {
          exec("/bin/zsh", ["-lic", `flutter emulators --launch ${JSON.stringify(m.id)}`], { timeout: 120000 });
          devScan.rescanAt = [Date.now() + 15000, Date.now() + 35000, Date.now() + 70000];
          close();
        }))));
  }

  frame(t) {
    const id = props()?.pane;
    const p = panes().find((x) => x.pane === id);
    const on = Boolean(p?.focused);
        const btn = (key, label, tip, command) => div().id(`${key}-${id}`).px(5).rounded(3).cursor_pointer().text_size(12).text_color(t.dim)
      .hover((s) => s.text_color(t.accent).bg(t.raised)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); run(command.name, command.args); })
      .child(label);
    return h_flex().id(`frame-${id}`).size_full().px(8).gap(7).items_center()
      .bg(on ? t.hover : t.chrome).border_b_1().border_color(on ? t.accent : t.border)
      .on_click(() => run("pane.focus", { pane: id }))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 220, props: { tab: "pane", target: { pane: id, terminal: p?.terminal } } }); })
      .child(div().text_size(10).text_color(on ? t.accent : t.dim).child("◆"))
      .when(Boolean(p?.program?.icon), (el) => el.child(icon(p.program, 14, t.foreground)))
      .child(div().flex_none().font_semibold().text_size(13).text_color(on ? t.accent : t.muted).child(p?.name || p?.program?.name || "Terminal"))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim)
        .child(p?.cwd ? folder(p.cwd) : ""))
      .when(Boolean(p?.status), (el) => el.child(h_flex().gap(4).items_center().text_size(11).text_color(t[p.status] ?? t.dim)
        .child(gem(t, p.status, 7)).child(p.status === "blocked" ? L("waiting") : L(p.status))))
      .child(btn("sr", "⇥", L("Split right"), { name: "pane.split", args: { pane: id, direction: "right" } }))
      .child(btn("sd", "⤓", L("Split down"), { name: "pane.split", args: { pane: id, direction: "down" } }))
      .child(btn("zm", p?.zoomed ? "⊟" : "⊞", p?.zoomed ? L("Restore") : L("Zoom"), { name: "pane.zoom", args: { pane: id } }))
      .child(btn("cl", "✕", L("Close"), { name: "pane.close", args: { pane: id } }));
  }

  sidetabs(t) {
    const stack = props()?.stack ?? "explorer";
    const active = find(layout(), stack)?.active;
    return h_flex().size_full().gap(4).px(6).items_end().bg(t.chrome).border_b_1().border_color(t.border)
      .children((props()?.tabs ?? [["files", "🎒", "Inventory", "Files"], ["run", "📜", "Skills", "Run & Debug"]]).map(([id, glyph, label, sub]) =>
        h_flex().id(`side-${id}`).h(26).px(10).gap(6).items_center().cursor_pointer().rounded_t(4)
          .bg(active === id ? t.raised : t.chrome).border_1().border_b_0().border_color(active === id ? t.accent : t.border)
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("layout.select", { stack, child: id }))
          .child(div().text_size(12).child(glyph))
          .child(div().font_semibold().text_size(13).text_color(active === id ? t.accent : t.muted).child(label))
          .when(Boolean(sub), (el) => el.child(div().text_size(10).text_color(t.dim).child(sub)))));
  }

  render(cx) {
    const t = theme();
    switch (props()?.role) {
      case "zones": return this.zones(t);
      case "hotbar": return this.hotbar(t);
      case "frame": return this.frame(t);
      case "sidetabs": return this.sidetabs(t);
      case "devices": return this.devices(t, cx);
      default: return div();
    }
  }
}
