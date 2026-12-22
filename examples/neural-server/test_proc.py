"""Programs the plug-ins start: ended as a whole when over time or when the server stops, and never
shown the server's credentials."""

from __future__ import annotations

import os
import subprocess
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from isolated import Isolated
from jobs import JobQueue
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


def test_a_lease_is_kept_while_a_load_cannot_be_ended(monkeypatch: pytest.MonkeyPatch) -> None:
    released: list[bool] = []

    class Lease:
        def release(self) -> None:
            released.append(True)

    go = threading.Event()

    class Stuck(SlowLoad):
        def load(self) -> None:
            go.wait(30)

    q = JobQueue({"slow-load": Stuck({})})
    monkeypatch.setattr(q, "stop_s", 0.2)
    q.submit("mesh", "slow-load", {"seed": 1}, {})
    time.sleep(0.2)
    q.lease = Lease()  # type: ignore[assignment]
    q.close()
    assert released == []
    go.set()
    q.worker.join(10)
