#!/usr/bin/env python3
"""
Distil the Claude Code session logs for this repository into transcripts/ so
that the conversation history is committed alongside the code and data it
produced.

WHY A DISTILLATION AND NOT A COPY. The raw logs for a project can be tens of
megabytes, of which the conversation - every prompt, every reply, the
reasoning, and every command issued - is a small fraction. The rest is tool
*output*: file dumps and query results whose originals are already in the
repository, at the same commit. Copying them in would multiply the repository
by the number of times a file was read. So tool results are reduced to a
one-line receipt: how much came back, and the first line of it.

WHY NO MODEL RUNS HERE. This is a parser, not an agent. It is invoked from a
git hook on every commit, so it has to be fast, free, and above all
deterministic: the same log must always produce the same file, or git would
show a diff on every commit where nothing was said. Redaction is mechanical for
the same reason - a regex either matches or it does not, and that is testable.

REDACTION IS BEST-EFFORT AND THAT IS DELIBERATE. The masking is here to keep
the obvious things (emails, tokens, keys) out of the history cheaply, not to
be a guarantee. It never blocks a commit and never drops a message; if it is
unsure, the text stays and the count is printed. If this repository is ever
pushed anywhere, its contents get a proper review at that point - the masking
here is not that review.

INCREMENTAL BY DESIGN. Session logs are append-only, so each source file is
remembered by size and offset and only its tail is read. A full pass takes a
few seconds; a normal commit reads a few dozen new lines. State lives in
.git/, not in the worktree, so it is never committed and a fresh checkout
simply rebuilds everything.

  tools/save_session.py            distil what is new
  tools/save_session.py --all      rebuild every transcript from scratch
  tools/save_session.py --stage    distil, then git add the results
  tools/save_session.py --install-hook   write .git/hooks/pre-commit
"""
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "transcripts"
STATE = REPO / ".git" / "claude-transcript-state.json"

ALL = "--all" in sys.argv
STAGE = "--stage" in sys.argv

def session_dir():
    """Claude Code names the log directory after the working directory."""
    base = Path.home() / ".claude" / "projects"
    for name in (str(REPO).replace("/", "-").replace("_", "-"),
                 str(REPO).replace("/", "-")):
        if (base / name).is_dir():
            return base / name
    return base / str(REPO).replace("/", "-")


SESSIONS = session_dir()

RESULT_HEAD = 200      # characters of a tool result kept as a receipt
INPUT_HEAD = 600       # characters of a tool input kept when it is not a command

# --------------------------------------------------------------- redaction
EMAIL = re.compile(r'\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b')
KEYED = re.compile(r'(?i)\b(pass(?:word|wd)?|secret|api[_-]?key|access[_-]?token'
                   r'|client[_-]?secret|auth[_-]?token)\b(\s*[:=]\s*)'
                   r'(["\']?)([^\s"\',;}]{4,})')
BEARER = re.compile(r'(?i)\b(bearer\s+)([A-Za-z0-9._~+/-]{12,}=*)')
USERINFO = re.compile(r'\b([a-z][a-z0-9+.-]*://)([^\s/@:"\']+):([^\s/@"\']+)@')
PEMKEY = re.compile(r'-----BEGIN [^-]*PRIVATE KEY-----.*?-----END [^-]*PRIVATE KEY-----',
                    re.S)

_hits = {"email": 0, "keyed": 0, "bearer": 0, "userinfo": 0, "key": 0}


def _tag(kind, value):
    """Stable pseudonym, so two mentions of one address stay visibly the same."""
    return f"<{kind}:{hashlib.sha256(value.encode()).hexdigest()[:6]}>"


def redact(s):
    if not s:
        return s

    def email(m):
        _hits["email"] += 1
        return _tag("email", m.group(0).lower())

    def keyed(m):
        _hits["keyed"] += 1
        return f"{m.group(1)}{m.group(2)}{m.group(3)}<redacted>"

    def bearer(m):
        _hits["bearer"] += 1
        return f"{m.group(1)}<redacted>"

    def userinfo(m):
        _hits["userinfo"] += 1
        return f"{m.group(1)}<redacted>@"

    def pem(m):
        _hits["key"] += 1
        return "<private key redacted>"

    s = PEMKEY.sub(pem, s)
    s = KEYED.sub(keyed, s)
    s = BEARER.sub(bearer, s)
    s = USERINFO.sub(userinfo, s)
    s = EMAIL.sub(email, s)
    return s


# --------------------------------------------------------------- rendering
REMINDER = re.compile(r'<system-reminder>.*?</system-reminder>', re.S)
# Slash commands and their local echo are UI plumbing, not conversation.
PLUMBING = re.compile(r'^\s*<(command-name|command-message|command-args|'
                      r'local-command-stdout|local-command-stderr)\b')


def clip(s, n):
    s = (s or "").strip()
    if len(s) <= n:
        return s
    return s[:n - 1].rstrip() + "…"


def text_of(content):
    """Flatten a message content field to (text, thinking, tool_uses, results)."""
    text, thinking, uses, results = [], [], [], []
    if isinstance(content, str):
        text.append(content)
        return text, thinking, uses, results
    if not isinstance(content, list):
        return text, thinking, uses, results
    for b in content:
        if not isinstance(b, dict):
            continue
        t = b.get("type")
        if t == "text":
            text.append(b.get("text") or "")
        elif t == "thinking":
            # Redacted reasoning arrives as an empty block; an empty
            # <details> is worse than nothing.
            if (b.get("thinking") or "").strip():
                thinking.append(b["thinking"])
        elif t == "tool_use":
            uses.append(b)
        elif t == "tool_result":
            results.append(b)
    return text, thinking, uses, results


def render_tool_use(b):
    name = b.get("name") or "tool"
    inp = b.get("input")
    if not isinstance(inp, dict):
        return f"`{name}`"
    if name == "Bash" and inp.get("command"):
        return "```sh\n" + redact(clip(inp["command"], 1500)) + "\n```"
    for k in ("file_path", "notebook_path", "path", "url", "pattern"):
        if inp.get(k):
            extra = ""
            if name in ("Edit", "Write", "NotebookEdit"):
                body = inp.get("new_string") or inp.get("content") or ""
                extra = f" ({len(body)} chars)"
            return f"`{name}` → `{redact(str(inp[k]))}`{extra}"
    return f"`{name}` " + redact(clip(json.dumps(inp, ensure_ascii=False),
                                      INPUT_HEAD))


def result_text(b):
    c = b.get("content")
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        return "\n".join(x.get("text") or "" for x in c
                         if isinstance(x, dict) and x.get("type") == "text")
    return ""


def render_result(b):
    s = result_text(b)
    lines = s.count("\n") + 1 if s else 0
    flag = " **error**" if b.get("is_error") else ""
    head = redact(clip(s.split("\n", 1)[0] if s else "", RESULT_HEAD))
    return f"> ←{flag} {lines} line(s), {len(s)} chars — {head}" if s else \
           f"> ←{flag} (no output)"


def render(rec, ctx):
    """One log record -> markdown, or None if it carries no conversation.

    ctx carries the last header written, so that a reply split across several
    records - reasoning, then text, then three tool calls - reads as one turn
    instead of five.
    """
    t = rec.get("type")
    if t not in ("user", "assistant"):
        return None
    if rec.get("isMeta"):
        return None
    msg = rec.get("message") or {}
    text, thinking, uses, results = text_of(msg.get("content"))
    stamp = (rec.get("timestamp") or "")[:16].replace("T", " ")
    side = " · subagent" if rec.get("isSidechain") else ""
    out = []

    if t == "user":
        body = REMINDER.sub("", "\n".join(text)).strip()
        if body and not PLUMBING.match(body):
            out.append(f"\n## {stamp}{side} · Jussi\n\n{redact(body)}\n")
            ctx["last"] = ["user", stamp]
        for b in results:
            out.append(render_result(b))
        return "\n".join(out) if out else None

    model = (msg.get("model") or "").replace("claude-", "")
    head = ["assistant", stamp, model, side]
    if (text or thinking or uses) and ctx.get("last") != head:
        out.append(f"\n### {stamp} · Claude ({model}){side}\n")
        ctx["last"] = head
    for th in thinking:
        out.append("<details><summary>reasoning</summary>\n\n"
                   + redact(th).strip() + "\n\n</details>\n")
    for tx in text:
        if tx.strip():
            out.append(redact(tx).strip() + "\n")
    for b in uses:
        out.append(render_tool_use(b))
    return "\n".join(out) if out else None


# --------------------------------------------------------------- the pass
def out_path(src, sid, first_stamp):
    day = (first_stamp or "0000-00-00")[:10]
    if "subagents" in src.parts:
        return OUT / "subagents" / f"{day}-{sid[:8]}-{src.stem}.md"
    return OUT / f"{day}-{sid[:8]}.md"


def first_record(src):
    with src.open(encoding="utf-8", errors="replace") as fh:
        for line in fh:
            try:
                j = json.loads(line)
            except Exception:
                continue
            if j.get("timestamp"):
                return j
    return {}


def process(src, state):
    key = str(src)
    st = state.get(key) or {}
    size = src.stat().st_size
    if not ALL and st.get("size") == size:
        return None
    head = first_record(src)
    sid = head.get("sessionId") or src.stem
    dst = Path(st.get("out") or out_path(src, sid, head.get("timestamp")))
    offset = 0 if (ALL or size < st.get("size", 0)) else st.get("offset", 0)

    dst.parent.mkdir(parents=True, exist_ok=True)
    if offset == 0:
        dst.write_text(
            f"# Session `{sid[:8]}` — started {(head.get('timestamp') or '')[:16].replace('T',' ')}\n\n"
            f"Branch `{head.get('gitBranch') or '?'}` · "
            f"distilled from `{src.name}` by `tools/save_session.py`. "
            f"Tool output is reduced to a one-line receipt; the originals are "
            f"in the repository at the commit this was written with.\n",
            encoding="utf-8")

    n = 0
    ctx = {"last": st.get("last_head")}
    with src.open(encoding="utf-8", errors="replace") as fh, \
            dst.open("a", encoding="utf-8") as w:
        fh.seek(offset)
        for line in fh:
            if not line.endswith("\n"):        # a record still being written
                break
            offset += len(line.encode("utf-8", "replace"))
            try:
                rec = json.loads(line)
            except Exception:
                continue
            chunk = render(rec, ctx)
            if chunk:
                w.write(chunk + "\n")
                n += 1

    # A session with no conversation in it - a launch that was closed again -
    # leaves nothing behind but a header. Do not commit the header.
    if n == 0 and not st:
        dst.unlink(missing_ok=True)
        state[key] = {"size": size, "offset": offset, "out": str(dst),
                      "empty": True}
        return None

    state[key] = {"size": size, "offset": offset, "out": str(dst),
                  "last_head": ctx.get("last")}
    return dst, n


def write_index(state):
    rows = []
    for key, st in sorted(state.items()):
        p = Path(st["out"])
        if not p.exists() or "subagents" in p.parts:
            continue
        rows.append((p.stem, p.relative_to(REPO), p.stat().st_size))
    lines = [
        "# Conversation history",
        "",
        "Every Claude Code session held in this repository, distilled by "
        "`tools/save_session.py` and committed with the work it produced. A "
        "session file is append-only: reading it top to bottom is reading the "
        "day in order.",
        "",
        "Tool *output* is not here - only a receipt saying how much came back. "
        "The output itself is the repository, at the commit each session was "
        "saved with, which is why the two belong together.",
        "",
        "Kept in step by `.git/hooks/pre-commit`, which runs the same script "
        "with `--stage`. The hook is not versioned - reinstall it after a "
        "fresh clone with `tools/save_session.py --install-hook`. Nothing "
        "here is generated by a model: it is a parser, so the same log always "
        "yields the same file and an unchanged conversation shows no diff.",
        "",
        "`subagents/` holds the side conversations spawned during a session; "
        "`memory/` is the project memory as it stood when each commit was made.",
        "",
        "| session | file | size |",
        "|---|---|---|",
    ]
    for stem, rel, size in rows:
        lines.append(f"| {stem} | [`{rel.name}`]({rel.name}) | {size/1024:.0f} kB |")
    (OUT / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def install_hook():
    hook = REPO / ".git" / "hooks" / "pre-commit"
    hook.write_text(
        "#!/bin/sh\n"
        "# Keep the conversation history in step with the commit it belongs to.\n"
        "# Written by tools/save_session.py --install-hook.\n"
        "#\n"
        "# The repository's interpreter is the venv; system python3 is the\n"
        "# fallback so that a checkout without a venv can still commit. The\n"
        "# script imports nothing outside the standard library, so either works.\n"
        "root=\"$(git rev-parse --show-toplevel)\"\n"
        "py=\"$root/.venv/bin/python\"\n"
        "[ -x \"$py\" ] || py=python3\n"
        "exec \"$py\" \"$root/tools/save_session.py\" --stage\n",
        encoding="utf-8")
    hook.chmod(0o755)
    print(f"installed {hook}")


def main():
    if "--install-hook" in sys.argv:
        install_hook()
        return
    if not SESSIONS.is_dir():
        print(f"no session logs at {SESSIONS}")
        return
    OUT.mkdir(exist_ok=True)
    state = {}
    if STATE.exists() and not ALL:
        try:
            state = json.loads(STATE.read_text())
        except Exception:
            state = {}

    srcs = sorted(SESSIONS.glob("*.jsonl")) + \
        sorted(SESSIONS.glob("*/subagents/*.jsonl"))
    touched = 0
    for src in srcs:
        r = process(src, state)
        if r:
            dst, n = r
            touched += 1
            print(f"  {src.name[:8]} → {dst.relative_to(REPO)} (+{n} messages)")
    write_index(state)

    # The project memory is part of the same accumulating context, and it is
    # a handful of small files. It rides along rather than getting its own
    # mechanism.
    mem = SESSIONS / "memory"
    if mem.is_dir():
        dstm = OUT / "memory"
        dstm.mkdir(exist_ok=True)
        for f in mem.glob("*.md"):
            body = redact(f.read_text(encoding="utf-8", errors="replace"))
            tgt = dstm / f.name
            if not tgt.exists() or tgt.read_text(encoding="utf-8") != body:
                tgt.write_text(body, encoding="utf-8")

    STATE.write_text(json.dumps(state, indent=1))
    hits = ", ".join(f"{k} {v}" for k, v in _hits.items() if v)
    print(f"{touched} session(s) updated" + (f"; masked: {hits}" if hits else ""))

    if STAGE:
        subprocess.run(["git", "add", "--", str(OUT)], cwd=REPO, check=False)


if __name__ == "__main__":
    main()
