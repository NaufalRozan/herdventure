"""What a hidden helper is doing, for the Herdventure's helper modal (watch.js asks about once a second).

usage: python3 watch.py task <output-file> <shell-pid>    a Claude Code background command's output
       python3 watch.py agent <log.jsonl> <meta.json>      a built-in sub-agent's steps

Prints JSON {done, lines: [[kind, text]], procs?}: procs (a running task) is its shell's process tree; kind "out" (command output), "text" (what the sub-agent
wrote), "tool" (a tool it called), "result" (what came back, one line). The last MAX lines only.
"""
import json, os, subprocess, sys
from collections import deque

MAX = 400
TAIL = 512 * 1024  # bytes of a command's output read from its end


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def processes(root):
    """The shell and everything under it: [{pid, depth, time, cpu, mem (MB), command}]."""
    try:
        ps = subprocess.run(["ps", "-axo", "pid=,ppid=,etime=,pcpu=,rss=,command="], capture_output=True, text=True, timeout=5).stdout
    except Exception:
        return []
    rows = {}
    kids = {}
    for l in ps.splitlines():
        f = l.split(None, 5)
        if len(f) < 6:
            continue
        pid, ppid = int(f[0]), int(f[1])
        rows[pid] = {"pid": pid, "time": f[2], "cpu": float(f[3]), "mem": round(int(f[4]) / 1024), "command": f[5][:600]}
        kids.setdefault(ppid, []).append(pid)
    out = []
    def walk(pid, depth):
        if pid in rows and len(out) < 60:
            out.append({**rows[pid], "depth": depth})
            for k in sorted(kids.get(pid, [])):
                walk(k, depth + 1)
    walk(root, 0)
    return out


def one_line(s, n=200):
    s = " ".join(str(s).split())
    return s[:n] + ("…" if len(s) > n else "")


def agent_entries(raw):
    try:
        d = json.loads(raw)
    except Exception:
        return []
    m = d.get("message") or {}
    content = m.get("content")
    out = []
    if d.get("type") == "assistant" and isinstance(content, list):
        for x in content:
            if x.get("type") == "text" and x.get("text", "").strip():
                out += [["text", l] for l in x["text"].strip().split("\n")]
            elif x.get("type") == "tool_use":
                inp = x.get("input") or {}
                what = inp.get("description") or inp.get("command") or inp.get("file_path") or inp.get("pattern") \
                    or inp.get("url") or inp.get("message") or json.dumps(inp, ensure_ascii=False)
                out.append(["tool", f"{x.get('name')}  {one_line(what)}"])
    elif d.get("type") == "user" and isinstance(content, list):
        for x in content:
            if x.get("type") == "tool_result":
                c = x.get("content")
                text = c if isinstance(c, str) else " ".join(y.get("text", "") for y in (c or []) if isinstance(y, dict))
                if text.strip():
                    out.append(["result", one_line(text)])
    return out


def main():
    kind, path, extra = sys.argv[1], sys.argv[2], sys.argv[3]
    lines = deque(maxlen=MAX)
    if kind == "task":
        done = not alive(int(extra))
        try:
            with open(path, "rb") as f:
                f.seek(max(0, os.path.getsize(path) - TAIL))
                text = f.read().decode("utf-8", "replace")
        except FileNotFoundError:
            text = ""
        for l in text.split("\n"):
            lines.append(["out", l.replace("\t", "    ")[:400]])
        while lines and not lines[-1][1].strip():
            lines.pop()
    else:
        try:
            done = bool(json.load(open(extra)).get("finished"))
        except Exception:
            done = False
        try:
            with open(path, encoding="utf-8", errors="replace") as f:
                for raw in f:
                    for e in agent_entries(raw):
                        lines.append(e)
        except FileNotFoundError:
            pass
    out = {"done": done, "lines": list(lines)}
    if kind == "task" and not done:
        out["procs"] = processes(int(extra))
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
