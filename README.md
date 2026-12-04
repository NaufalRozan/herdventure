# Herdventure for Herdr

Your coding agents as chibi heroes on a floating island. Agents that are working fight the Slime
King, agents that need you wait at the quest board, and passing tests, commits and pushes become
critical strikes, treasure and fireworks.

![Herdventure](herdventure/preview.png)

![The arena: heroes and helpers fighting the Slime King](media/arena.png)

| Folder | What it is | Herdr type |
|---|---|---|
| [`herdventure/`](herdventure/) | **The mod**: the island and the Guild hero list, for your own window. It docks on the left. | mod |
| [`herdventure-studio/`](herdventure-studio/) | **Bonus layout**: a whole game-styled workspace around the island, with an MMORPG title bar and hotbar, a system monitor, and VS Code-style Workspace, Debug & Run and Source Control panels. | layout |

## What it does

- **Heroes for agents:** each agent terminal is a hero. Working ones fight the Slime King, ones
  waiting for you stand at the quest board with "!", and clicking them answers the question.
- **Events from your work:** passing tests and builds are critical strikes, commits and pushes pay
  gold and fireworks, failures summon minions. Claude Code background commands and sub-agents
  appear as little helpers.
- **A guild shop:** click a building on the island (or the gold chip) to spend gold on name dyes,
  hero titles, one-use battle items and a Hall of Fame. Text only: no extra art, a few hundred bytes
  of storage.
- **Light on the machine:** the quality chip on the island picks *high* (smooth motion), *balanced*
  (the default, stepped motion, about a third of the CPU) or *eco* (fewer redraws, still when the
  window is in the background).
- **English and Indonesian:** the `EN`/`ID` button.

Each folder has a `RECIPE.md` (the brief an agent can build it from) and a `preview.png`.

## Install

Ask your Herdr agent: *"Add the Herdventure mod from https://github.com/NaufalRozan/herdventure/tree/main/herdventure"* (or
`herdventure-studio` for the layout). It follows the steps in Herdr's `AGENTS.md`. By hand:

- **Mod:** copy `herdventure/mods/herdventure` to `~/.config/herdr-app/mods/`.
- **Layout:** copy everything inside `herdventure-studio/` (`layouts/`, `mods/`, `themes/`) into
  `~/.config/herdr-app/`, merge its `keys.json` into yours, then run `layout.switch
  herdventure-studio`.

Install one or the other, not both: both carry a `herdventure` mod.

No agents running yet? Open the command palette and pick **Herdventure: demo on/off**. Made-up
heroes then fill the island, with a scripted fight. Nothing real is shown, and nothing is saved
while the demo is on.

Requirements:

- `python3` on PATH.
- Claude Code, for fight events and hidden helpers. Other agents still appear as heroes.
- The studio layout's Debug & Run panel and device chip are for Flutter and Node, and its system
  monitor is macOS-only.

## Privacy

Everything runs on your machine, and nothing is sent anywhere. Before installing, here is what the
mods touch:

- **herdventure** runs its own Python scripts (`tools/tasks.py`, `events.py`, `watch.py`, standard
  library only) and `ps`.
  - It reads Claude Code's local files under `~/.claude` (or `CLAUDE_CONFIG_DIR`): session ids,
    transcripts, sub-agent logs and background task output.
  - From transcripts it uses only Bash commands, whether they failed, and the end of their output.
    It needs these to turn tests, builds, commits and pushes into game events.
  - It writes only its own localStorage (camera, boss level) and a few Herdr shared values in
    `shared.json` (gold and shop items, language, quality, demo, task list).
- **herdventure-studio** adds the following:
  - `herdventure-stats` reads system stats and the process list.
  - `herdventure-hud` runs `flutter devices` and `flutter emulators`.
  - The `herdventure-files`, `-changes`, `-run` and `-editor` panels and `herdventure-goto` run `git`, `find` and your
    project's run commands. They read your workspace files and the optional `~/.config/herdr-app/workspaces.json`.

Your terminal and space names show on the island, so mind them in screenshots.

## Known limits

- Tested on macOS only. The studio layout's system monitor needs macOS; Linux is untested.
- Fight events and helpers come from Claude Code's local files. Other agents show as heroes
  without events.
- Gold lives on your machine and can be edited by hand. There is no leaderboard, so cheating only
  spoils your own game.
- The art is about 28 MB, half of it mirrored copies (Herdr cannot flip images).

## Rebuilding the art

The atlases in `art/hd/` are ready to use. `tools/build.py` and `tools/fx.py` only re-make them
from source sheets, which are not in this repo. Point the tools at your own sheets with
`HERDVENTURE_SRC` / `HERDVENTURE_FX`, or with `tools/local.json`, which is git-ignored.

## License

Code: [MIT](LICENSE). Art: the hero, helper, Slime King, island and attack-effect images were
generated with AI (Google Gemini) and then sliced and edited. See [LICENSE](LICENSE) for the
details.
