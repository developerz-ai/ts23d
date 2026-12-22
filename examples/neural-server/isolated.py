"""Process isolation for plug-ins: `load()` starts a child process that imports and loads the
plug-in, `run()` sends it the job, `unload()` ends the process. Freeing a big PyTorch pipeline
in-process does not return all of its VRAM (module globals, autotune caches, CUDA context: on an
RTX 3090 ~6 GB stayed held after unloading Pixal3D and TRELLIS.2 then ran out of memory); ending
the process always does. On by default for plug-ins that set `isolate = True`; a profile can
override per plug-in with `isolate = false|true`. `abort()` ends a running job, or a load, at once (the server
stops): SIGTERM, on which the child first ends the program its plug-in is running, then SIGKILL. The
child is this very file, run with an environment of its own: the server's without its credentials,
except the ones a model fetches its weights with. What a process starts with stays readable in /proc,
whatever it deletes later. They talk through a pipe (multiprocessing's pickled messages); what the
child prints goes into the server's log, without credentials.
"""

from __future__ import annotations

import contextlib
import logging
import signal
import subprocess
import sys
import threading
import traceback
from multiprocessing import Pipe
from multiprocessing.connection import Connection
from pathlib import Path
from typing import IO, Any

from plugins import _proc
from plugins.base import Job, Plugin, PluginError, Result

log = logging.getLogger("t3d-neural")


def _child(conn: Connection) -> None:
    signal.signal(signal.SIGTERM, _proc.on_term)
    try:
        search, path, cls_name, options = conn.recv()
        sys.path[:] = search
        from registry import _import

        plugin: Plugin = getattr(_import(Path(path)), cls_name)(options)
        plugin.load()
        conn.send(("ready", None))
    except Exception:  # noqa: BLE001 - sent to the parent, which fails the load with it
        conn.send(("err", traceback.format_exc(limit=8)))
        return
    with contextlib.suppress(EOFError):  # the server is gone
        while (job := conn.recv()) is not None:
            try:
                conn.send(("ok", plugin.run(job)))
            except Exception as e:  # noqa: BLE001 - sent to the parent, which fails the job with it
                conn.send(("err", f"{type(e).__name__}: {e}\n{traceback.format_exc(limit=8)}"))
    plugin.unload()


class Isolated(Plugin):
    """Wraps a plug-in instance; same interface, the model lives in a child process."""

    def __init__(self, inner: Plugin) -> None:
        super().__init__(inner.options)
        self.inner = inner
        self.name = inner.name  # type: ignore[misc]
        self.task = inner.task  # type: ignore[misc]
        self.licence = inner.licence  # type: ignore[misc]
        self.vram_gb = inner.vram_gb  # type: ignore[misc]
        self.gpu = inner.gpu  # type: ignore[misc]
        self.ram_gb = inner.ram_gb  # type: ignore[misc]
        self.proc: subprocess.Popen[bytes] | None = None
        self.conn: Connection | None = None

    def available(self) -> str | None:
        return self.inner.available()

    def weights_sha256(self) -> str | None:
        return self.inner.weights_sha256()

    def load(self) -> None:
        parent, child = Pipe()
        cls = type(self.inner)
        path = _file(cls)
        with child:
            self.proc = subprocess.Popen(
                [sys.executable, str(Path(__file__).resolve()), str(child.fileno())],
                env={**_proc.tool_env(keep=_proc.MODEL_KEYS), "PYTHONUNBUFFERED": "1"},
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                pass_fds=(child.fileno(),),
            )
        threading.Thread(target=_log_output, args=(self.name, self.proc.stdout), daemon=True).start()
        self.conn = parent
        with contextlib.suppress(OSError):  # ended already: `_recv` says so
            parent.send((sys.path, path, cls.__name__, self.inner.options))
        kind, err = self._recv()
        if kind != "ready":
            self.unload()
            raise PluginError(f"{self.name} failed to load in its process:\n{err}")
        super().load()

    def run(self, job: Job) -> Result:
        if self.conn is None:
            raise PluginError(f"{self.name} is not loaded")
        self.conn.send(job)
        kind, value = self._recv()
        if kind != "ok":
            raise PluginError(str(value))
        return value

    def abort(self, force: bool = False) -> None:
        """End the child, from another thread than the one that loads, runs or unloads it. `force`: also
        one that does not get to its SIGTERM handler, deep inside a library."""
        proc = self.proc
        if proc is not None:
            (proc.kill if force else proc.terminate)()

    def unload(self) -> None:
        if self.conn is not None:
            with contextlib.suppress(OSError):  # the child is already gone; waiting below reaps it
                self.conn.send(None)
            self.conn.close()
            self.conn = None
        if self.proc is not None:
            try:
                self.proc.wait(timeout=60)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
            self.proc = None
        super().unload()

    def _recv(self) -> tuple[str, Any]:
        assert self.conn is not None
        try:
            return self.conn.recv()
        except (EOFError, OSError):
            code = None
            if self.proc is not None:
                with contextlib.suppress(subprocess.TimeoutExpired):
                    code = self.proc.wait(timeout=10)
            return "err", f"{self.name} process died (exit code {code}; killed by the OOM killer?)"


def _log_output(name: str, out: IO[bytes]) -> None:
    """What the child prints, line by line into the server's log and without a credential: it has the
    token its weights are fetched with. Of a progress bar the last state counts."""
    with out:
        while line := out.readline(1 << 16):
            if not line.endswith(b"\n") and len(line) == 1 << 16:  # a token could be cut in two here
                while (rest := out.readline(1 << 16)) and not rest.endswith(b"\n"):
                    pass
                log.info("%s: (a line of more than 64 KB)", name)
                continue
            text = _proc.without_credentials(line.decode(errors="replace").rstrip().rsplit("\r", 1)[-1])
            if text:
                log.info("%s: %s", name, text[:2000])


def _file(cls: type) -> str:
    mod = sys.modules[cls.__module__]
    if mod.__file__ is None:
        raise PluginError(f"{cls.__name__}: module {cls.__module__} has no file to re-import")
    return mod.__file__


if __name__ == "__main__":
    _child(Connection(int(sys.argv[1])))
