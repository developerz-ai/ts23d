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
import signal
import subprocess
import tempfile
from pathlib import Path
from typing import IO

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
# The end of an output that is read: errors quote its last lines.
_READ_BYTES = 8 << 20

_running: set[subprocess.Popen[bytes]] = set()


def tool_env(keep: tuple[str, ...] = ()) -> dict[str, str]:
    """os.environ without credentials, except the names in `keep`."""
    names, values = (_SAYS_SECRET, _SECRET_WORD), (_URL_WITH_PASSWORD, _KEYED_VALUE)
    return {
        k: v
        for k, v in os.environ.items()
        if k in keep or not (any(r.search(k) for r in names) or any(r.search(v) for r in values))
    }


def _tail(f: IO[bytes]) -> str:
    f.seek(max(0, f.seek(0, os.SEEK_END) - _READ_BYTES))
    return f.read().decode(errors="replace").replace("\r\n", "\n")


def _kill(p: subprocess.Popen[bytes]) -> None:
    with contextlib.suppress(ProcessLookupError):  # it, and all it started, has already exited
        os.killpg(p.pid, signal.SIGKILL)


def kill_running() -> None:
    """End every program `execute` is waiting for (the server stops)."""
    for p in list(_running):
        _kill(p)


def execute(
    cmd: list[str], timeout_s: float, cwd: Path | None = None, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    """Run `cmd` to its end, and end what it leaves running; its output is captured. PluginError when it
    runs over `timeout_s`."""
    # Files, not pipes: a helper that outlives the program holds a pipe open, and its end, not the
    # program's, would be what is waited for.
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        p = subprocess.Popen(
            cmd,
            cwd=cwd,
            env=tool_env() if env is None else env,
            stdin=subprocess.DEVNULL,
            stdout=out,
            stderr=err,
            start_new_session=True,
        )
        _running.add(p)
        try:
            p.wait(timeout=timeout_s)
        except subprocess.TimeoutExpired:
            raise PluginError(
                f"{cmd[0]} ran over {timeout_s:g} s: raise `timeout_s` in the profile, or ask for a smaller job"
            ) from None
        finally:
            _kill(p)
            p.wait()
            _running.discard(p)
        return subprocess.CompletedProcess(cmd, p.returncode, _tail(out), _tail(err))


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
