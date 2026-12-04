# Herdventure

Every coding agent in every Herdr space becomes a chibi fantasy hero on one hand-painted floating
island. Heroes that are working walk to the arena and fight the Slime King. Heroes waiting on you
stand at the quest board with a "!". Finished heroes cheer by the fountain, and idle ones wander,
then fall asleep by the campfire. What the agents run in their terminals becomes part of the fight:
a passing test is a critical strike, a failing one summons a minion, a commit opens a treasure
chest and a push sets off fireworks. A second view, the Guild, lists every hero with its helpers.
The mod's words are in English by default, and one button switches them to Indonesian.

![Herdventure](preview.png)

## What you see

- **The island** (`props.part: "world"`, the default; docks on the left, 460px wide):
  - A painted island fills the block: a guild hall up the stairs, a quest board, a forge and a
    tower, a fountain plaza, a campfire, a pond, an arena ring where the Slime King sits, and a dock
    over animated sea.
  - The island is cut into a ground layer and a foreground layer, so heroes walk behind trees and
    roofs.
  - At night (19:00–05:00) a `#0a0f3a66` veil covers it; at dusk (18:00, 05:00 and 06:00) a
    `#5a3a8a33` veil does.
  - **Top-left pill:** "Herdventure" in the theme's accent, the hero count, `⚔ n` for working
    heroes, `! n` for blocked heroes, the guild's gold `◆ 145` in `#ffd23f`, and ☀ or ☾.
  - **Bottom-right buttons**, each a 22px chip:
    - `EN`/`ID` switches the language.
    - `Quality: high / balanced / eco` sets how the island moves (see How it behaves).
    - `−` and `+` zoom (the current zoom % sits between them).
    - `⤢` shows the whole island.
    - `◎` jumps to the active hero.
  - **Heroes** are about 40px tall, with a 9.5px name tag above. The tag shows the space or
    terminal name, cut at 16 characters, and turns accent when that agent is focused.
  - The **Slime King** has an HP bar and the label `Slime King Lv 94 · 9.8k/11k` in `#ffd8d0`.
    Damage numbers pop above it: white for hits, `#ff6b6b` for "ouch", `#c8d0e0` for MISS, and
    `#ffd23f` for gold.
  - While it regenerates, green `+` marks (`#5dff86`, `#a8ffb8`) float up from it.
  - Banners appear as a dark pill 40px from the top for 4.2s (e.g. "flutter test passed — critical
    strike!").
- **The Guild** (`props.part: "roster"`):
  - A 30px header reads "Guild" and "2 heroes · 1 helper".
  - Below it, one card per hero, sorted blocked, then working, then done, then idle. Each card has
    an animated portrait, the space name, the status in its theme color ("Casting…", "Waiting for
    you", "Done", "Resting"), how long ago, the program name, and "Kael · Archmage" on the right.
  - Each card's helpers sit under it, indented, with "└".
- **The dialogue window:** a 700×430 overlay with the hero's portrait on the left. On the right are
  the question the agent is asking, its numbered choices as buttons, a reply box and
  `Esc · Decline` / `Enter · Choose` / `Open terminal` / `Close`.
- **The helper window:** a 760×500 overlay for a background command or a built-in sub-agent. It
  has Output / Command / Processes tabs, live output and the process tree.

## How it behaves

- **Who plays whom:**
  - Every agent with no agent ancestor is a hero. Rin (Swordmaster), Kael (Archmage), Momo
    (Cleric), Bram (Blacksmith), Yuki (Ranger), Zed (Shadow), Lumi (Alchemist) and Taro (Paladin)
    are picked from a hash of the terminal address.
  - Right-click a hero (on the island or in the Guild) to step to the next one. The pick is
    shared in `herdventure.hero`.
  - Terminals started under an agent, Claude Code background commands and Claude Code built-in
    sub-agents become small helpers that follow their hero: Pip (Squire), Nori (Apprentice),
    Bolt (Golem) and Kit (Fox Spirit).
- **working:**
  - The hero walks along the paths to the arena. Swordmaster, Blacksmith, Shadow and Paladin fight
    up close; Archmage, Ranger, Alchemist and Cleric take ranged slots around the ring.
  - Every blow has a travelling effect (arrow, spell, potion, heal) and an impact. Now and then
    the hero uses a bigger skill.
  - The Slime King attacks back on its own timer: the hit hero is knocked back with "ouch", or the
    attack misses.
  - Helpers fight beside their hero with smaller blows.
  - When the King's HP reaches 0, it shows "VICTORY!" and "Slime King Lv N defeated", then comes
    back one level higher with 12% more HP per level.
  - Out of a fight, the King heals 0.07% of its max HP per tick. Each live minion adds 0.012% per
    tick.
- **blocked:** the hero walks to the quest board with a bobbing "!". Clicking it (or its Guild
  card) opens the dialogue window. A choice sends that number, Esc sends `esc`, and a typed reply
  is sent with Enter.
- **done:** a short cheer, then waiting around the fountain with a ✔ on the tag.
- **idle:** the hero wanders the paths. After 8 minutes idle it sleeps by the campfire.
- **Terminal events:** checked every 3 seconds while the island shows, for Claude Code agents only.
  - A passing test or build: a critical strike for 4% of max HP, all minions vanish, +20 or +15
    gold.
  - A failing test or build: the King heals 3% and summons a minion (5 at most, each gone after
    2 minutes).
  - `git commit`: a sparkle and +50 gold.
  - `git push`: four fireworks and +80 gold.
  - Any other failing command: an "error" pop and an instant counterattack.
- **Clicks:**
  - Left-click a hero to focus its pane (or answer it when it is blocked). Left-click a helper to
    peek at its terminal or open the helper window.
  - Drag to pan and scroll to zoom (1× to 4×).
  - The quality chip cycles three modes:
    - **high:** walks, shots and damage numbers slide natively, with up to 12 live effects.
    - **balanced** (the default): everything steps on a 200 ms beat, at most 5 frames a second,
      with no native motion and up to 8 effects.
    - **eco:** a 400 ms beat and no attack effects. The island holds still while the window is not
      in front.
    - The HUD's pulses run only in high.
  - `EN`/`ID` switches every copy of the mod at once.
- **Palette:** "Herdventure: Guild (hero list)" and "Herdventure: island in a tab" open either view
  as a tab.
- **Demo mode:** "Herdventure: demo on/off" (`herdventure.demo`, also `herdr-app do herdventure.demo`)
  swaps in eight made-up heroes: api-server, web-app, mobile, infra, auth (working), docs
  (blocked), design (done) and landing (idle). Four of them get helpers, and a scripted event
  fires every 6s. Clicks on demo heroes do nothing, and gold and level are not saved.
- **Saved between runs** in localStorage: the King's level (`bossLv`), the camera (`cam-<ver>`),
  quality (`perf`, also shared `herdventure.perf`), language (`lang`, also shared `herdventure.lang`)
  and the last event seen (`evAt`). Gold, shop items and records live in shared `herdventure.guild`
  (an older `gold` in localStorage moves there once).

### The guild shop

- **Opening it:**
  - Click a building on the island: the Guild Hall opens Looks, the forge opens Battle, and the quest
    board opens the Hall of Fame.
  - The click boxes sit around the map's door nodes, so they follow a regenerated island.
  - The gold chip and "Herdventure: guild shop" in the palette also open the shop.
- **Looks:**
  - Name dyes cost 300 each and titles 500 each.
  - Clicking a dye or title tries it on in the preview on the right.
  - "Buy & wear" pays for what is not owned yet.
  - Once bought, either can be put on any hero; both show over the hero on the island and in the
    Guild list.
- **Battle:** one-use items.
  - A critical potion makes the next blow hit 3×.
  - A slime bomb bursts every minion.
- **Guild:** the Hall of Fame (1500) adds a chip to the Guild list's header.
  - The chip shows the highest boss slain and the kill count, and takes no extra height.
  - Hovering shows the top-damage hero too; clicking opens the Hall of Fame tab.
  - Records start from the boss's level (it only rises on a kill).
- **Storage:** everything lives in one shared value, `herdventure.guild`, of a few hundred bytes. Nothing
  adds art or animation.
- **Writes:**
  - Each event pays once, however many islands are open.
  - Records are written by one island at most every 30 s, not once per blow.

## Built from

- **One mod, `mods/herdventure/`, chosen by props in `main.js`:**
  - `{part: "world"}` (default) renders the World class.
  - `{part: "roster"}` renders the Guild.
  - `{dialog: true, terminal}` renders the dialogue (`dialog.js`).
  - `{watch: task}` renders the helper window (`watch.js`).
  - `mod.json`: `"place": "left", "size": 460`, plus the two palette entries.
- **Modules:**
  - `sprites.js`: heroes, helpers, `party()`, sprite clipping and Claude Code task polling.
  - `i18n.js`: the `en`/`id` word table, `tr()`, shared `herdventure.lang`.
  - Demo mode lives in `sprites.js`: `demoOn()`, `liveAgents()`, shared `herdventure.demo`.
  - `art/*.js`: the island's walk graph, the HD atlas version and the effect atlas version.
- **Herdr APIs:**
  - Reads: `agents()`, `terminals()`, `theme()`, `props()`, `settings()`, `window()`.
  - Shared values: `shared`/`setShared` (`herdventure.hero`, `herdventure.tasks`, `herdventure.lang`).
  - Overlays and commands: `openOverlay`, `closeOverlay`, `nextCommand()` (`herdventure.talk`,
    from the Guild).
  - Terminal access: `hc read/keys/send`.
  - Commands it runs: `pane.focus`, `terminal.peek`, `tab.new`.
  - Program runs: `exec` of `python3` and `/bin/sh`.
- **Programs it runs** (all in `tools/`, Python 3 standard library only):
  - `tasks.py`, every 8s (20s with the window in the back): finds each `claude` process with
    `HC_TERMINAL_ID` through `ps`, and lists its background commands and sub-agents from its
    session files.
  - `events.py`, every 3s: reads the last 4 MB of each such session's transcript for Bash results
    from the last 180s and sorts them into test, build, commit, push and error.
  - `watch.py`, about once a second while the helper window is open: tails a background command's
    output or a sub-agent's log, plus `ps` for its process tree.
  - `kill -0` / `grep` through `sh` to drop finished helpers.
- **Art:**
  - `art/hd/`: per-hero 4×6 atlases (idle, work, skill, happy, blocked, sleep), mirrored `-l`
    copies and 4×2 walk sheets.
  - The Slime King's 4×3 sheet, the island's ground and foreground, and the sea.
  - `fx-<hero>` effect atlases: rows travel, impact and skill, 4 frames each.
  - `art/*-2.png`: a hand-drawn fallback set.
  - All of it is built by `tools/build.py`, `slice.py` and `fx.py` from source sheets that are
    not shipped (see Watch out).

## Watch out

- **CPU is spent on how often the window repaints, not how much is drawn.** Each redraw of a mod
  repaints the whole window, and any running native animation (`.loop`, a `.transition` in
  progress, even one 3px blinking dot) repaints it at the screen's rate, 120 a second on a ProMotion
  Mac.
  - Measured on an M1 Pro: Herdr took about 35% CPU with sliding walks and loops, about 12% with
    everything stepped on a 200 ms beat, and about 6% with the island still.
  - So the default mode uses no native motion, and every frame duration is a whole number of
    beats, so all changes land on the same redraw.

- **Privacy:** this mod reads files outside its folder and runs programs. It reads Claude Code's
  own files under `~/.claude` (or `CLAUDE_CONFIG_DIR`): `sessions/<pid>.json`, the session
  transcripts, `subagents/*.meta.json`, and background task output files. From the transcripts it
  keeps only Bash commands, their exit status and the end of their output. Nothing is sent
  anywhere. It writes only its own localStorage and a few Herdr shared values
  (`herdventure.guild`, `.lang`, `.perf`, `.hero`, `.demo`, `.tasks`, `.lead`, `.shopAt`) in
  `shared.json`; `herdr-app check` writes none of them. Other agents (Codex, etc.) still
  show as heroes, but get no terminal events or hidden helpers.
- Heroes' terminal names show on the island and in the Guild: mind them in screenshots.
- The rebuild tools look for source sheets in `HERDVENTURE_SRC` / `HERDVENTURE_FX`, then
  `tools/local.json` (`{"src": "...", "fx": "..."}`, keep it private), then `sources/` in the mod.
  Without them the shipped atlases still work: the tools are only for re-making art.
- `fx.py` treats any argument as a hero filter: `fx.py --help` rebuilds nothing useful but bumps
  the atlas version.
- Hero sheets need clear grid lines. `slice.py` tries a dark threshold of 90, then 135, because
  dark-green lines (Kael) and light ones (Bram) both occur.
- Walking stays on a graph of island nodes (`art/island-hd.js`), and wander jitter never goes up
  a path. Without that, heroes climbed onto the guild roof and into the fountain.
- Pip's and Bolt's effect sheets don't fully match their work poses yet.
- Many heroes at once: effects are capped (12 live, 3 impacts), and ranged slots fan out in rings.
- The first event poll ignores anything older than 20s, and `evAt` stops replays after a
  reload.
- **Assumes:** macOS with `python3` on PATH (Linux should work but is untested), and Claude Code
  as the agent for events and helpers.
- **Gold is honor-based:** the purse is a local value, so anyone can edit it. There is no server and
  no leaderboard, so this only spoils one's own game.

## Done when

- `herdr-app check mods/herdventure` passes, and the island docks on the left with the painted
  island, sea and Slime King.
- A Claude Code agent that starts working walks to the arena, the King's HP drops, and effects fly.
- An agent asking a question stands at the board with "!", and clicking it shows the question and
  its numbered choices. Choosing one answers the terminal.
- Running a passing `flutter test` (or `npm test`, `pytest`, …) in an agent shows the
  "test passed — critical strike!" banner and adds 20 gold. A failing one adds a minion.
- A Claude Code background command appears as a helper beside its hero and in the Guild, and
  clicking it shows its live output.
- "Herdventure: demo on/off" fills the island with eight named heroes and a fight. Turning it off
  brings the real agents back.
- `EN` → `ID` turns "Resting" into "Santai" in both views.
- The quality chip cycles high → balanced → eco. In balanced, with one hero fighting, Herdr uses
  about a third of the CPU it uses in high.
- Right-clicking a hero changes its character, and the change survives a reload.
