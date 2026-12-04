"""What just happened in each Claude Code agent's session, for the Herdventure's fight events.

usage: python3 events.py  ->  JSON list of {terminal, id, kind, ok, label, t}

For each running `claude` in a Herdr terminal (HC_TERMINAL_ID), the end of its session transcript
(and of its sub-agents' logs written to lately) is read for Bash calls that came back in the last
WINDOW seconds, and each is sorted by what it ran:
  test    - a test runner (flutter/dart test, npm test, pytest, jest, vitest, go/cargo test, ...)
  build   - a build, an analyzer or a type check (flutter build/analyze, npm run build, tsc, ...)
  commit  - git commit          push - git push
  error   - anything else that failed (exit code not 0)
ok: the call succeeded. id: the tool call's id, so the mod acts on each once. t: when (ms).
Commands that only look at things (grep, cat, ...) and background starts are skipped.
"""
import glob, json, os, re, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tasks import sh  # noqa: E402

HOME = os.path.expanduser("~")
TAIL = 4 * 1024 * 1024  # bytes read from the end of a transcript (pictures make its lines huge)
BIG = 256 * 1024        # lines longer than this (a picture, a long read) are not Bash calls: skipped unparsed
WINDOW = 180        # seconds

TEST = re.compile(r"\b(?:flutter|dart)\s+test\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bpytest\b|\bjest\b|\bvitest\b"
                  r"|\bgo\s+test\b|\bcargo\s+test\b|\bgradlew?\s+\S*[tT]est|\bxcodebuild\b.*\btest\b|\brspec\b|\bphpunit\b"
                  r"|\bmix\s+test\b|\bpython3?\s+-m\s+(?:unittest|pytest)\b|\bplaywright\s+test\b")
BUILD = re.compile(r"\b(?:flutter|dart)\s+(?:build|analyze)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:build|lint|typecheck)\b"
                   r"|\bcargo\s+(?:build|check|clippy)\b|\bgo\s+(?:build|vet)\b|\bgradlew?\s+\S*(?:assemble|build)"
                   r"|\bxcodebuild\b|\btsc\b|\bmake\b|\bvite\s+build\b|\beslint\b|\bmvn\b|\bswift\s+build\b")
COMMIT = re.compile(r"\bgit\b[^|;&\n]*\bcommit\b(?![^|;&\n]*--dry-run)")
PUSH = re.compile(r"\bgit\b[^|;&\n]*\bpush\b(?![^|;&\n]*--dry-run)")
# A piped run (`flutter test | tail`) exits 0 even when it fails: its output says so.
FAILED = re.compile(r"Some tests failed|\b[1-9]\d* (?:tests? )?failed\b|Tests?: +[1-9]\d* failed|\bFAILED\b|BUILD FAILED"
                    r"|FAILURE:|Compilation failed|error TS\d+|\b[1-9]\d* errors? (?:found|generated)|^error(?:\[E\d+\])?:", re.M)
LOOK = re.compile(r"^\s*(?:grep|rg|cat|echo|printf|sed|awk|head|tail|ls|find|wc|which|type|file|stat|du|ps|herdr-app)\b")


def kind_of(cmd):
    # What is run, not what is said: heredoc bodies and quoted strings go first.
    c = re.sub(r"<<-?\s*['\"]?(\w+)['\"]?.*?\n\1\b", "", cmd, flags=re.S)
    c = re.sub(r"'[^']*'|\"(?:[^\"\\]|\\.)*\"", "''", c)
    c = re.sub(r"^(?:\s*cd\s+[^;&|]+(?:;|&&)\s*)+", "", c)
    if LOOK.match(c):
        return None
    for k, rx in (("test", TEST), ("build", BUILD), ("commit", COMMIT), ("push", PUSH)):
        if rx.search(c):
            return k
    return "error"


def label_of(cmd):
    c = re.sub(r"^(?:\s*cd\s+[^;&|]+(?:;|&&)\s*)+", "", cmd).split("\n")[0]
    c = re.sub(r"(?:/[^\s/'\"]+)+/([^\s/'\"]+)", r"\1", c)
    return c[:48] + ("…" if len(c) > 48 else "")


def when(s):
    try:
        return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def read_tail(path):
    try:
        with open(path, "rb") as f:
            size = os.path.getsize(path)
            f.seek(max(0, size - TAIL))
            data = f.read()
        lines = data.split(b"\n")
        return lines[1:] if size > TAIL else lines
    except Exception:
        return []


def events(path, term, since):
    calls, out = {}, []
    for raw in read_tail(path):
        if len(raw) > BIG or b'"tool_use' not in raw:
            continue
        try:
            d = json.loads(raw)
        except Exception:
            continue
        content = (d.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for x in content:
            if not isinstance(x, dict):
                continue
            if x.get("type") == "tool_use" and x.get("name") == "Bash":
                inp = x.get("input") or {}
                if not inp.get("run_in_background") and inp.get("command"):
                    calls[x.get("id")] = inp["command"]
            elif x.get("type") == "tool_result" and x.get("tool_use_id") in calls:
                t = when(d.get("timestamp", ""))
                if t < since:
                    continue
                cmd = calls[x["tool_use_id"]]
                ok = not (x.get("is_error") in (True, "True", "true"))
                k = kind_of(cmd)
                if ok and k in ("test", "build"):
                    c = x.get("content")
                    text = c if isinstance(c, str) else " ".join(y.get("text", "") for y in (c or []) if isinstance(y, dict))
                    ok = not FAILED.search(text[-6000:])
                if k is None or (k == "error" and ok) or (k in ("commit", "push") and not ok):
                    continue
                out.append({"terminal": term, "id": x["tool_use_id"], "kind": k, "ok": ok, "label": label_of(cmd), "t": t})
    return out


def main():
    now = time.time()
    since = int((now - WINDOW) * 1000)
    ps = sh(["ps", "-axo", "pid=,comm="]).splitlines()
    claudes = [l.split(None, 1)[0] for l in ps if l.strip() and os.path.basename(l.split(None, 1)[-1].strip()) == "claude"]
    out = []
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
        logs = glob.glob(os.path.join(config, "projects", "*", f"{session}.jsonl"))
        logs += [p for p in glob.glob(os.path.join(config, "projects", "*", session, "subagents", "agent-*.jsonl"))
                 if now - os.stat(p).st_mtime < WINDOW]
        for p in logs:
            if now - os.stat(p).st_mtime < WINDOW:
                out += events(p, term, since)
    print(json.dumps(out))


if __name__ == "__main__":
    main()
