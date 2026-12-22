"""Shared by plug-ins that drive a model through its own documented CLI in its own environment
(UniRig, UniMate, HairDeck pin conflicting stacks: bpy, spconv, old numpy). Each such plug-in names
`repo` (the checkout) and `python` (that env's interpreter) in its profile table; the env's bin dir
goes first on PATH so the repo's shell scripts find the same `python`. Output of a failed command
is kept (last 40 lines) in the job error: the model's own words are the best fix hint.

`execute` is how every plug-in starts a program: in its own process group, so running over time (or
stopping the server, `kill_running`) ends all of it, and so does the program's own end: what it left
running in its group ends with it. Killing only the first process leaves a launch script's python
holding the GPU, and the pipes, which the server would then wait on forever.
`tool_env` is what the program sees: this environment without its credentials.
"""

from __future__ import annotations

import contextlib
import os
import re
import selectors
import signal
import subprocess
import time
from pathlib import Path
from urllib.parse import unquote

from plugins.base import Job, Plugin, PluginError


# The same rule as toolEnv in src/neural/tool-env.ts.
_SAYS_SECRET = re.compile(
    r"TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|API_?KEY|CONN(ECTION)?_?STR|WEBHOOK", re.I
)
_SECRET_WORD = re.compile(r"(^|_)(KEY|KEYS|PASS|PAT|AUTH|COOKIE|DSN)(_|$)", re.I)
_URL_WITH_PASSWORD = re.compile(r"^[a-z][a-z0-9+.-]*://[^/\s@]*:[^/\s@]*@", re.I)
_KEYED_VALUE = re.compile(
    r"(^|[;&?\s])(AccountKey|SharedAccessKey|SharedAccessSignature|password|pwd|sig)\s*=", re.I
)

# What a model's own code may see: it downloads its (gated) weights on first use.
MODEL_KEYS = ("HF_TOKEN", "HF_TOKEN_PATH", "HUGGING_FACE_HUB_TOKEN")
# What a variable with a secret's name holds when it is a switch.
_FLAGS = {"", "0", "1", "true", "false", "yes", "no", "on", "off", "none"}
_KEPT = 1 << 20  # bytes kept of each output: its end, whose last lines errors quote
_LOOK_S = 0.05  # how often a program that keeps its outputs open is asked whether it has ended
_GRACE_S = 1.0  # for what an ended program left in its pipes, while another writes on into them

_running: set[subprocess.Popen[bytes]] = set()
_starting = False
_stop_asked = False


def tool_env(keep: tuple[str, ...] = ()) -> dict[str, str]:
    """os.environ without credentials, except the names in `keep`."""
    names, values = (_SAYS_SECRET, _SECRET_WORD), (_URL_WITH_PASSWORD, _KEYED_VALUE)
    return {
        k: v
        for k, v in os.environ.items()
        if k in keep or not (any(r.search(k) for r in names) or any(r.search(v) for r in values))
    }


def _kill(p: subprocess.Popen[bytes]) -> None:
    with contextlib.suppress(ProcessLookupError):  # it, and all it started, has already exited
        os.killpg(p.pid, signal.SIGKILL)


def _start(cmd: list[str], cwd: Path | None, env: dict[str, str]) -> subprocess.Popen[bytes]:
    """Started and in `_running` as one step for `on_term`, which would miss a program in between."""
    global _starting
    _starting = True
    try:
        p = subprocess.Popen(
            cmd,
            cwd=cwd,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )
        _running.add(p)
        return p
    finally:
        _starting = False
        if _stop_asked:
            _end()


def _end() -> None:
    kill_running()
    os._exit(143)


def on_term(*_: object) -> None:
    """The SIGTERM handler of a plug-in's own process: end its program, then itself."""
    global _stop_asked
    _stop_asked = True
    if not _starting:
        _end()


def _watch(p: subprocess.Popen[bytes], timeout_s: float) -> tuple[str, str]:
    """Read both outputs until `p` has ended, keeping the end of each. Its own end counts, not that of
    the pipes: a helper it left behind holds them open."""
    assert p.stdout is not None and p.stderr is not None
    tails = {p.stdout.fileno(): bytearray(), p.stderr.fileno(): bytearray()}
    until, over = time.monotonic() + timeout_s, None
    with selectors.DefaultSelector() as sel:
        for fd in tails:
            sel.register(fd, selectors.EVENT_READ)
        while True:
            if over is None and p.poll() is not None:
                _kill(p)  # what it left running in its group
                over = time.monotonic() + _GRACE_S
            if over is None and time.monotonic() >= until:
                raise subprocess.TimeoutExpired(p.args, timeout_s)
            ready = sel.select(_LOOK_S if over is None else 0)
            for key, _ in ready:
                chunk = os.read(key.fd, 1 << 16)
                tail = tails[key.fd]
                tail += chunk
                if len(tail) > 2 * _KEPT:
                    del tail[:-_KEPT]
                if not chunk:
                    sel.unregister(key.fd)
            if over is not None and (not ready or time.monotonic() >= over):
                out, err = (bytes(t[-_KEPT:]).decode(errors="replace") for t in tails.values())
                return out.replace("\r\n", "\n"), err.replace("\r\n", "\n")


def _credentials() -> set[str]:
    """The values this process withholds from programs, whole and in the parts that are the secret."""
    kept = tool_env()
    found: set[str] = set()
    for value in (v for k, v in os.environ.items() if k not in kept):
        url = _URL_WITH_PASSWORD.match(value)
        password = url[0].split("://", 1)[1].split(":", 1)[1][:-1] if url else ""
        keyed = [re.split(r"[;&\s]", value[m.end() :], maxsplit=1)[0] for m in _KEYED_VALUE.finditer(value)]
        found |= {value.strip(), password, unquote(password), *(k.strip() for k in keyed)}
    return found - _FLAGS


def without_credentials(text: str) -> str:
    """`text` as a client or a log may have it: a model quotes the token it was refused with. As in
    src/neural/secrets.ts, a value of eight characters or more is blanked, and a text with a shorter
    one in it (as a word) is withheld: blanking a few letters would cut up any text."""
    values = sorted(_credentials(), key=len, reverse=True)
    for v in values:
        if len(v) >= 8:
            text = re.sub(re.escape(v), "…", text, flags=re.I)
    short = "|".join(re.escape(v) for v in values if len(v) < 8)
    if short and re.search(rf"(?<![a-z0-9])(?:{short})(?![a-z0-9])", text, re.I):
        return "(withheld: it holds a credential too short to blank)"
    return text


def kill_running() -> None:
    """End every program `execute` is waiting for (the server stops)."""
    for p in list(_running):
        _kill(p)


def execute(
    cmd: list[str], timeout_s: float, cwd: Path | None = None, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    """Run `cmd` to its end, and end what it leaves running; its output is captured. PluginError when it
    runs over `timeout_s`."""
    p = _start(cmd, cwd, tool_env() if env is None else env)
    try:
        out, err = _watch(p, timeout_s)
    except subprocess.TimeoutExpired:
        raise PluginError(
            f"{cmd[0]} ran over {timeout_s:g} s: raise `timeout_s` in the profile, or ask for a smaller job"
        ) from None
    finally:
        _kill(p)
        p.wait()
        _running.discard(p)
        for pipe in (p.stdout, p.stderr):
            if pipe is not None:
                pipe.close()
    return subprocess.CompletedProcess(cmd, p.returncode, out, err)


def missing(p: Plugin, marker: str) -> str | None:
    repo, py = p.option_path("repo"), p.option_path("python")
    if repo is None or not (repo / marker).exists():
        return f"repo not found ({repo}/{marker}); set `repo` in the profile"
    if py is None or not os.access(py, os.X_OK):
        return f"python '{py}' is not an executable; set `python` to the model env's interpreter"
    return None


def run(p: Plugin, job: Job, args: list[str], timeout_s: float = 3600, env: dict[str, str] | None = None) -> str:
    repo, py = p.option_path("repo"), p.option_path("python")
    assert repo is not None and py is not None
    e = {**tool_env(keep=MODEL_KEYS), **(env or {})}
    e["PATH"] = f"{py.parent}{os.pathsep}{e.get('PATH', '')}"
    cmd = [str(py) if a == "{python}" else a for a in args]
    job.log.append(" ".join(cmd))
    r = execute(cmd, float(p.options.get("timeout_s", timeout_s)), cwd=repo, env=e)
    if r.returncode != 0:
        tail = "\n".join((r.stdout + r.stderr).splitlines()[-40:])
        raise PluginError(f"{p.name}: `{' '.join(cmd[:3])} …` exited {r.returncode}:\n{tail}")
    return r.stdout + r.stderr


def newest(d: Path, pattern: str) -> Path:
    found = sorted(d.rglob(pattern), key=lambda f: f.stat().st_mtime)
    if not found:
        raise PluginError(f"no {pattern} under {d} after the run")
    return found[-1]
