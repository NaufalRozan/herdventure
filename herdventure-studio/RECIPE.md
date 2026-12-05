# Herdventure Studio

A full-window, game-flavored workspace built around the Herdventure island. On the left are the
Guild of heroes, the island where your agents fight the Slime King, and a small system monitor. In
the middle is the active terminal tab. On the right are VS Code-style Workspace, Debug & Run and
Source Control panels, with an MMORPG title bar and hotbar around it all. Made for Flutter and web
work with Claude Code agents. The `herdventure` mod in this repo's other folder is the same island
on its own.

![Herdventure Studio](preview.png)

## What you see

Theme `herdventure` (`themes/herdventure.json`): canvas `#0e0d17`, background `#12111c`, surface
`#1b1a28`, border `#2d2b40`, accent `#a99bff`, working `#8fb2ff`, blocked `#f5b86b`, done `#7fdcae`.
There is no system title bar: the traffic lights sit at 14,13. Terminal padding is 8×6.

- **Title bar** (`herdventure-hud` role `zones`, 40px, drags the window):
  - On the left, a ⚜ logo and "Herdventure".
  - Then each space as a "zone" chip with its status dot. The tooltip shows `ctrl-1`… and the git
    branch. A `+` adds a space.
  - On the right are ☰ (command palette), ⚙ (settings) and a `☀ 14:50` clock.
- **Body** (a row, 8px padding and gap, 2px dividers that show the accent on hover):
  - **Left column** (520px, 300–900):
    - Guild (`herdventure` part `roster`, weight 2, min 110).
    - The island (`herdventure` part `world`, weight 5, min 260, background `#14123a`, shadow
      `md`).
    - `herdventure-stats` (192px), which shows: chip, cores, RAM, uptime; CPU % with a bar history; RAM,
      Disk and Battery bars; Net speeds; the top three processes.
    - All three are bordered and rounded 10px.
  - **Middle:** the active tab's panes.
    - Each pane has a 28px `herdventure-hud` `frame` banner: program icon, title, status gem, and split
      right / split down / zoom / close.
    - Panes are rounded 10px, with a 1.5px accent ring on focus, 8px gaps, and a 0.15 veil on
      unfocused panes.
  - **Right column** (360px, 260–720): two stacks, each with a 32px `herdventure-hud` `sidetabs` header.
    - The upper stack holds "Workspace" (`herdventure-files`) and "Debug & Run" (`herdventure-run`).
    - The lower stack holds "Source Control" (`herdventure-changes`): repositories, changes, a commit
      box and the graph.
- **Hotbar** (`herdventure-hud` role `hotbar`, 48px, drags the window):
  - The shown space's tabs as skill slots, with `+` for a new tab.
  - `! n waiting` (pulsing) and `⚒ n working`.
  - 🌍 / 🗂 toggles for the left and right columns.
  - The Flutter device chip.

## How it behaves

- **Island and Guild:** everything in the `herdventure` recipe. Agents are heroes, working ones
  fight the Slime King, blocked ones wait at the quest board, done ones cheer, and idle ones wander
  and sleep. Tests, builds, commits and pushes become fight events.
- **Status colors** run through the chrome: zone dots, pane gems and hotbar counts use working
  `#8fb2ff`, blocked `#f5b86b` and done `#7fdcae`.
- **Language:** the island's `EN`/`ID` button also switches the title bar, hotbar, pane banners
  and system monitor (shared `herdventure.lang`).
- **Title bar:** click a zone to switch space, `+` for a new space, ☰ for the palette and ⚙ for
  settings.
- **Hotbar:**
  - Click a slot to show that tab.
  - 🌍 hides or shows the left column (`layout.toggle {id: "realm"}`); 🗂 does the same for the
    right one (`side`).
  - The device chip lists `flutter devices` and emulators. Picking one sets the device that
    Debug & Run uses.
- **Workspace / Source Control:** each space shows the folders of its VS Code workspace.
  - Click the name at the right of the Files header to pick what this space shows:
    - Automatic.
    - A `*.code-workspace` found in the space's folder or the one above, up to two levels deep.
    - Another `.code-workspace` from the file picker, or a plain folder from the folder picker.
  - The pick is kept per space id in shared `herdventure.workspaces`, and the header shows it in the
    accent color. Source Control, Debug & Run and Go to File follow it at once, with no restart.
  - Automatic means: by space name in `workspaces.json` in the Herdr app folder, else a
    `*.code-workspace` in the space's folder or the one above.
  - Opening a file or diff splits a `herdventure-editor` pane beside the terminal, with one group
    of tabs per Herdr tab. Its syntax colors follow the theme: `#b9a4ff` keywords, `#7fdcae`
    strings and `#76728f` comments on dark themes, and VS Code's light colors on light ones.
- **Debug & Run:**
  - Lists `.vscode/launch.json` configurations, package scripts and artisan commands.
  - Each run gets its own terminal tab. Flutter runs take hot reload and hot restart. There are no
    breakpoints.
- **Keys** (`keys.json`, section `layout:herdventure-studio`): `cmd-j` answers the waiting hero
  (`herdventure.talk`), and `cmd-p` opens Go to File (`mod.open:herdventure-goto`), a fuzzy file finder
  over the workspace.

## Built from

- **Node tree** (`layouts/herdventure-studio.json`):
  ```
  column #root (theme herdventure, titlebar none, canvas)
  ├─ block #zones        herdventure-hud {role: zones}               40px
  ├─ row #body           padding 8, gap 8
  │  ├─ column #realm    520px
  │  │  ├─ block #guild  herdventure {part: roster}          weight 2
  │  │  ├─ block #world  herdventure {part: world}           weight 5
  │  │  └─ block #mac    herdventure-stats                              192px
  │  ├─ block #main      tab: active, pane header herdventure-hud {role: frame} 28px
  │  └─ column #side     360px
  │     ├─ stack #explorer  header herdventure-hud {role: sidetabs}: #files herdventure-files, #run herdventure-run
  │     └─ stack #scm       header herdventure-hud {role: sidetabs}: #changes herdventure-changes
  └─ block #hotbar       herdventure-hud {role: hotbar, toggles}     48px
  ```
- **Mods** (all in `mods/`, all `"place": "none"`):
  - `herdventure`
  - `herdventure-hud`
  - `herdventure-stats`
  - `herdventure-files`, `herdventure-changes`, `herdventure-run` and `herdventure-editor` (the
    files and changes panels are clones of Herdr's `files` and `changes`)
  - `herdventure-goto`
- **Herdr APIs:**
  - Reads: `spaces()`, `panes()`, `agents()`, `layout()`, `focused()`, `home()`, `appHome()`,
    `readTextFile`, `pickFiles`, `pickFolder`.
  - Shared values: `shared`/`setShared` (`run.devices`, `herdventure.lang`, `herdventure.workspaces`, …).
  - Commands: `space.new`, `app.palette`, `app.settings`, `layout.toggle`, `pane.split`,
    `pane.zoom`, `pane.close`, `pane.focus`.
- **Programs it runs:**
  - `herdventure`'s Python tools (see its recipe).
  - `herdventure-stats`: one `sh` run of `top`, `vm_stat`, `sysctl`, `df`, `pmset`, `netstat` and `ps` every few
    seconds while the window shows.
  - `herdventure-hud`: `flutter devices --machine` and `flutter emulators` through a login `zsh`.
  - `herdventure-files`/`-changes`/`-run`/`-editor`: `git`, `find`, and the project's package manager or `flutter run`.
  - `herdventure-goto`: `git ls-files`, else `find`.
- **Art:** the island and heroes (see `herdventure`). The chrome uses text glyphs (⚜ ⚔ ⚒ 🌍 🗂)
  and Herdr's program icons.

## Watch out

- **Privacy:**
  - `herdventure` reads Claude Code's session files and transcripts under `~/.claude` (Bash
    commands and results only; nothing leaves the machine).
  - The `herdventure-files`/`-changes`/`-run`/`-editor` and `herdventure-goto` mods read the space's workspace and `workspaces.json`.
  - `herdventure-stats` reads the process list.
  - Nothing reaches the network.
- `workspaces.json` (`{"Space name": "~/path/x.code-workspace"}`) is the person's own file in the
  Herdr app folder. It is not part of the layout.
  - Herdr's reported pane `cwd` can be another space's folder, so look a space up by name first.
  - Search for a `.code-workspace` only after that file has been read.
- Debug & Run and the device chip assume Flutter (`fvm` is honored) or Node, on macOS. `herdventure-stats`
  is macOS-only (`vm_stat`, `pmset`).
- The left column is 520px. Below about 300px the island's zoom buttons crowd.
- The `herdventure` mod here is `"place": "none"` so it doesn't also dock into your own layout. The
  standalone copy in `../herdventure` docks on the left. Install only one of them.
- Switching away with `ctrl-shift-l` keeps your own layout as it was.

## Done when

- `herdr-app check` passes for each mod in `mods/`, and `layout.switch {name: "herdventure-studio"}`
  shows the title bar, the three columns and the hotbar.
- The island and Guild behave as in the `herdventure` recipe.
- `herdventure-stats` shows live CPU, RAM, Disk and Battery.
- A space whose folder holds a `.code-workspace` lists that workspace's folders under Workspace and
  its repositories under Source Control.
- Clicking a changed file opens a diff in a viewer pane beside the terminal.
- 🌍 and 🗂 on the hotbar hide and show the side columns.
- `cmd-p` opens Go to File, and `cmd-j` opens the dialogue of a waiting agent.
- `ID` on the island turns the hotbar's "working" into "bekerja".
