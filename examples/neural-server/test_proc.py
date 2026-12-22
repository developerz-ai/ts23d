"""Programs the plug-ins start: ended as a whole when over time or when the server stops, and never
shown the server's credentials."""

from __future__ import annotations

import os
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from isolated import Isolated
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


def test_programs_see_no_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("MESHY_API_KEY", "GH_TOKEN", "HF_TOKEN", "SSH_AUTH_SOCK", "KEY_ROUTER_URL"):
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("DATABASE_URL", "postgres://me:pw@db/x")
    monkeypatch.setenv("CUDA_HOME", "/cuda")
    withheld = {"MESHY_API_KEY", "GH_TOKEN", "HF_TOKEN", "SSH_AUTH_SOCK", "KEY_ROUTER_URL", "DATABASE_URL"}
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
