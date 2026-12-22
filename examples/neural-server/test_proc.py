"""Programs the plug-ins start: ended as a whole when over time or when the server stops, and never
shown the server's credentials."""

from __future__ import annotations

import os
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from gpu import GpuLease
from isolated import Isolated
from jobs import GpuPolicy, JobQueue
from plugins import _proc
from plugins.base import Job, Plugin, PluginError, Result
from server import create_app


def running(marker: str) -> bool:
    return subprocess.run(["pgrep", "-f", marker], capture_output=True, check=False).returncode == 0


def gone(marker: str) -> bool:
    for _ in range(100):
        if not running(marker):
            return True
        time.sleep(0.05)
    return False


def test_over_time_the_whole_program_ends_not_only_its_first_process() -> None:
    # A launch script whose child holds the pipes: killing `sh` alone would leave it, and hang here.
    t0 = time.monotonic()
    with pytest.raises(PluginError, match="ran over 0.3 s: raise `timeout_s`"):
        _proc.execute(["sh", "-c", "sleep 61.25 & sleep 61.25"], 0.3)
    assert time.monotonic() - t0 < 10
    assert gone("sleep 61.25")


def test_a_helper_left_running_ends_with_its_program() -> None:
    # It writes to its own log and holds no pipe, so nothing waits for it, and nothing would end it.
    r = _proc.execute(["sh", "-c", "sleep 61.375 >/dev/null 2>&1 & echo started"], 10)
    assert (r.returncode, r.stdout) == (0, "started\n")
    assert gone("sleep 61.375")


def test_a_program_that_ends_while_its_helper_holds_the_output_is_a_success() -> None:
    t0 = time.monotonic()
    r = _proc.execute(["sh", "-c", "sleep 61.4 & echo done; echo note >&2; exit 0"], 20)
    assert (r.returncode, r.stdout, r.stderr) == (0, "done\n", "note\n")
    assert time.monotonic() - t0 < 15
    assert gone("sleep 61.4")


def test_of_a_program_that_never_stops_talking_only_the_end_is_kept(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    talk = "yes 0123456789abcdef | head -c 40000000; echo; echo last; echo why >&2; exit 3"
    r = _proc.execute(["sh", "-c", talk], 60)
    assert (r.returncode, r.stdout[-6:], r.stderr) == (3, "\nlast\n", "why\n")
    assert len(r.stdout) <= 1 << 20 and list(tmp_path.iterdir()) == []  # nor is it on the disk


def test_a_helper_out_of_reach_that_writes_on_does_not_keep_the_job(monkeypatch: pytest.MonkeyPatch) -> None:
    read = os.read

    def slowly(fd: int, n: int) -> bytes:
        got = read(fd, n)
        time.sleep(0.02)  # by the time it returns there is more to read, always
        return got

    monkeypatch.setattr(os, "read", slowly)
    t0 = time.monotonic()
    r = _proc.execute(["sh", "-c", "setsid yes 61.4375 & sleep 0.2; exit 0"], 30)
    assert r.returncode == 0 and time.monotonic() - t0 < 15
    assert gone("yes 61.4375")  # its pipe is closed: writing on ends it


def test_programs_see_no_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("MESHY_API_KEY", "GH_TOKEN", "HF_TOKEN", "SSH_AUTH_SOCK", "KEY_ROUTER_URL"):
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("DATABASE_URL", "postgres://me:pw@db/x")
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", "x")
    monkeypatch.setenv("SLACK_WEBHOOK_URL", "x")
    monkeypatch.setenv("STORAGE", "AccountName=a;AccountKey=x==")
    monkeypatch.setenv("CUDA_HOME", "/cuda")
    withheld = {"MESHY_API_KEY", "GH_TOKEN", "HF_TOKEN", "SSH_AUTH_SOCK", "KEY_ROUTER_URL", "DATABASE_URL"}
    withheld |= {"AZURE_STORAGE_CONNECTION_STRING", "SLACK_WEBHOOK_URL", "STORAGE"}
    env = _proc.tool_env()
    assert not withheld & set(env)
    assert env["CUDA_HOME"] == "/cuda" and env["PATH"] == os.environ["PATH"]
    assert "HF_TOKEN" in _proc.tool_env(keep=("HF_TOKEN",))  # a model CLI fetching gated weights
    shown = _proc.execute(["sh", "-c", 'echo "${GH_TOKEN-withheld}"'], 10).stdout
    assert shown.strip() == "withheld"


class Sleeper(Plugin):
    name = "sleeper"
    task = "mesh"
    licence = "MIT (test)"

    def run(self, job: Job) -> Result:
        _proc.execute(["sh", "-c", f"sleep {self.options['s']} & sleep {self.options['s']}"], 60)
        raise PluginError("not reached")


@pytest.mark.parametrize("isolate, seconds", [(False, "61.5"), (True, "61.75")])
def test_stopping_the_server_ends_the_running_program(isolate: bool, seconds: str) -> None:
    plugin = Sleeper({"s": seconds})
    app = create_app({"sleeper": Isolated(plugin) if isolate else plugin})
    body = {"contract": "t3d-neural/1", "task": "mesh", "model": "sleeper", "request": {"seed": 1}, "inputs": {}}
    with TestClient(app) as c:
        c.post("/v1/jobs", json=body)
        for _ in range(400):
            if running(f"sleep {seconds}"):
                break
            time.sleep(0.05)
        else:
            raise AssertionError("the job never started its program")
        root: Path = app.state.queue.workroot
        assert root.is_dir()
        t0 = time.monotonic()
    assert time.monotonic() - t0 < 20
    assert gone(f"sleep {seconds}") and not root.exists()


class SlowLoad(Plugin):
    name = "slow-load"
    task = "mesh"
    licence = "MIT (test)"

    def load(self) -> None:
        Path(self.options["pid"]).write_text(str(os.getpid()))
        time.sleep(120)

    def run(self, job: Job) -> Result:
        raise PluginError("not reached")


def test_stopping_the_server_ends_a_model_that_is_still_loading(tmp_path: Path) -> None:
    """Its process holds the GPU: the lease may only be given back once it is gone."""
    pid = tmp_path / "pid"
    q = JobQueue({"slow-load": Isolated(SlowLoad({"pid": str(pid)}))})
    q.submit("mesh", "slow-load", {"seed": 1}, {})
    for _ in range(400):
        if pid.exists() and pid.read_text():
            break
        time.sleep(0.05)
    t0 = time.monotonic()
    q.close()
    assert time.monotonic() - t0 < 20
    assert not q.worker.is_alive() and not Path(f"/proc/{pid.read_text()}").exists()


def test_stopping_the_server_ends_a_model_whose_process_was_about_to_start(monkeypatch: pytest.MonkeyPatch) -> None:
    """Asked to stop before there was a process to end: it must not be left to load."""
    plugin = Isolated(SlowLoad({"pid": os.devnull}))
    about, load = threading.Event(), plugin.load

    def late() -> None:
        about.set()
        while not q.closing:
            time.sleep(0.01)
        time.sleep(0.5)  # `close` has looked for something to end by now, and found nothing
        load()

    monkeypatch.setattr(plugin, "load", late)
    q = JobQueue({"slow-load": plugin})
    monkeypatch.setattr(q, "stop_s", 20)
    q.submit("mesh", "slow-load", {"seed": 1}, {})
    assert about.wait(20)
    q.close()
    assert not q.worker.is_alive() and plugin.proc is None


class OnGpu(Plugin):
    name = "on-gpu"
    task = "mesh"
    licence = "MIT (test)"
    gpu = True

    def load(self) -> None:
        self.options["loads"].append(1)

    def run(self, job: Job) -> Result:
        raise PluginError("not reached")


def test_stopping_the_server_ends_a_wait_for_the_gpu(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Left waiting, the job would take the card and load its model after the server is gone."""
    monkeypatch.setenv("TS23D_HOME", str(tmp_path))
    other = GpuLease("another program")
    other.acquire(0)
    loads: list[int] = []
    q = JobQueue({"on-gpu": OnGpu({"loads": loads})}, gpu=GpuPolicy(wait_s=600))
    monkeypatch.setattr(q, "stop_s", 20)
    state = q.get(q.submit("mesh", "on-gpu", {"seed": 1}, {}))
    assert state is not None
    for _ in range(400):
        if state.waiting:
            break
        time.sleep(0.05)
    fds = len(os.listdir("/proc/self/fd")) if Path("/proc/self/fd").exists() else 0
    q.close()
    assert not q.worker.is_alive() and not q.workroot.exists()
    if fds:
        assert len(os.listdir("/proc/self/fd")) < fds  # the lock file it waited on is closed
    other.release()
    assert loads == [] and state.status == "failed"


def test_a_lease_is_kept_while_a_load_cannot_be_ended(monkeypatch: pytest.MonkeyPatch) -> None:
    released: list[bool] = []

    class Lease:
        def release(self) -> None:
            released.append(True)

    go, loading = threading.Event(), threading.Event()
    ran: list[bool] = []

    class Stuck(SlowLoad):
        def load(self) -> None:
            loading.set()
            go.wait(30)

        def run(self, job: Job) -> Result:
            ran.append(True)
            return Result([])

    q = JobQueue({"slow-load": Stuck({})})
    monkeypatch.setattr(q, "stop_s", 0.2)
    q.submit("mesh", "slow-load", {"seed": 1}, {})
    assert loading.wait(20)
    q.lease = Lease()  # type: ignore[assignment]
    q.close()
    assert released == []
    go.set()  # the load returns after all: whoever still runs gives the card back, and runs no job
    q.worker.join(10)
    assert released == [True] and ran == [] and not q.worker.is_alive()
