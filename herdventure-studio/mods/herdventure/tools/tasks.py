"""What Claude Code agents are doing out of sight: background commands and built-in sub-agents.

usage: python3 tasks.py  ->  JSON list of {terminal, kind: "task"|"agent", id, label, since}

Herdr only sees terminals, so the mod asks this every few seconds. For each running `claude`:
- its terminal: HC_TERMINAL_ID in the process environment;
- its session: <config>/sessions/<pid>.json (config = CLAUDE_CONFIG_DIR, else ~/.claude);
- background commands: child shells whose output goes to .../tasks/<id>.output and whose id the
  session transcript lists as a "backgroundTaskId" (a foreground command writes there too);
- sub-agents: <config>/projects/*/<session>/subagents/agent-*.meta.json not yet "finished"
  (and written to in the last 30 minutes, so a session that died doesn't leave them behind).
"""
import glob, json, mmap, os, re, subprocess, time

HOME = os.path.expanduser("~")
STALE = 30 * 60


def sh(args):
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=5).stdout
    except Exception:
        return ""


def transcript_find(path, needles):
    """Which needles (bytes) occur in the transcript, read through mmap (it can be large)."""
    try:
        with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
            return {n: m.rfind(n) for n in needles}
    except Exception:
        return {}


def describe(path, pos):
    """(label, command) of the Bash call whose result sits at pos in the transcript: the label is its
    description, else its first command line (without a leading `cd …;`, paths as file names)."""
    try:
        with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
            line = m[m.rfind(b"\n", 0, pos) + 1: m.find(b"\n", pos)]
            use = re.search(rb'"tool_use_id":"(toolu_[A-Za-z0-9]+)"', line)
            if not use:
                return None, None
            call = m.rfind(b'"id":"' + use.group(1) + b'"')
            if call < 0:
                return None, None
            call_line = m[m.rfind(b"\n", 0, call) + 1: m.find(b"\n", call)]
            c = re.search(rb'"command":"((?:[^"\\]|\\.)*)"', call_line)
            command = json.loads(b'"' + c.group(1) + b'"').strip() if c else None
            d = re.search(rb'"description":"((?:[^"\\]|\\.)*)"', call_line)
            if d:
                return json.loads(b'"' + d.group(1) + b'"'), command
            if not command:
                return None, None
            cmd = re.sub(r"^(cd\s+\S+\s*(;|&&)\s*)+", "", command).split("\n")[0]
            cmd = re.sub(r"(?:/[^\s/'\"]+)+/([^\s/'\"]+)", r"\1", cmd)
            return cmd[:60] + ("…" if len(cmd) > 60 else ""), command
    except Exception:
        return None, None


def main():
    ps = sh(["ps", "-axo", "pid=,ppid=,comm="]).splitlines()
    procs = [l.split(None, 2) for l in ps if l.strip()]
    claudes = [p[0] for p in procs if len(p) == 3 and os.path.basename(p[2]) == "claude"]
    out = []
    shells = {}
    for p in procs:
        if len(p) == 3 and p[1] in claudes and os.path.basename(p[2]) in ("zsh", "bash", "sh"):
            shells.setdefault(p[1], []).append(p[0])
    # Where each child shell writes: one lsof for all of them.
    outputs = {}
    kids = [s for v in shells.values() for s in v]
    if kids:
        pid = None
        for l in sh(["lsof", "-a", "-d", "1", "-p", ",".join(kids), "-Fpn"]).splitlines():
            if l.startswith("p"):
                pid = l[1:]
            elif l.startswith("n") and l.endswith(".output") and "/tasks/" in l:
                outputs[pid] = l[1:]
    for pid in claudes:
        env = dict(re.findall(r"(?:^| )(HC_TERMINAL_ID|CLAUDE_CONFIG_DIR)=(\S+)", sh(["ps", "eww", "-o", "command=", "-p", pid])))
        term = env.get("HC_TERMINAL_ID")
        if not term:
            continue
        config = env.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
        try:
            session = json.load(open(os.path.join(config, "sessions", f"{pid}.json")))["sessionId"]
        except Exception:
            continue
        transcript = next(iter(glob.glob(os.path.join(config, "projects", "*", f"{session}.jsonl"))), None)
        # Background commands.
        ids = {}
        for s in shells.get(pid, []):
            o = outputs.get(s)
            if o:
                ids[os.path.basename(o)[: -len(".output")]] = (o, s)
        if ids and transcript:
            found = transcript_find(transcript, [f'"backgroundTaskId":"{i}"'.encode() for i in ids])
            for i, (o, shell) in ids.items():
                pos = found.get(f'"backgroundTaskId":"{i}"'.encode(), -1)
                if pos < 0:
                    continue
                try:
                    since = int(os.stat(o).st_birthtime * 1000)
                except Exception:
                    since = None
                label, command = describe(transcript, pos)
                out.append({"terminal": term, "kind": "task", "id": i, "label": label or "Perintah di latar belakang", "since": since,
                            "command": (command or "")[:8000],
                            "output": o, "pid": int(shell)})
        # Built-in sub-agents.
        for meta in glob.glob(os.path.join(config, "projects", "*", session, "subagents", "agent-*.meta.json")):
            try:
                m = json.load(open(meta))
                log = meta[: -len(".meta.json")] + ".jsonl"
                if m.get("finished") or time.time() - os.stat(log if os.path.exists(log) else meta).st_mtime > STALE:
                    continue
                out.append({"terminal": term, "kind": "agent", "id": os.path.basename(meta)[6: -len(".meta.json")],
                            "label": m.get("description") or m.get("agentType") or "Sub-agent",
                            "since": int(os.stat(meta).st_birthtime * 1000), "log": log, "meta": meta})
            except Exception:
                continue
    print(json.dumps(out))


if __name__ == "__main__":
    main()
