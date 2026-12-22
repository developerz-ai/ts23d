"""A plug-in in a process of its own: what it is started with, and that it can be ended at any moment,
with the program it runs."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

from isolated import Isolated
from jobs import JobQueue
from plugins import _proc
from plugins.base import Job, Plugin, PluginError, Result

HERE = Path(__file__).resolve().parent


class ShowsNames(Plugin):
    name = "shows-names"
    task = "mesh"
    licence = "MIT (test)"

    def run(self, job: Job) -> Result:
        first = Path("/proc/self/environ").read_bytes().split(b"\0")
        raise PluginError(" ".join(sorted(v.split(b"=")[0].decode() for v in first)))


def names_of(p: Isolated) -> set[str]:
    with pytest.raises(PluginError) as e:
        p.run(Job("j", "mesh", p.name, {}, {}, Path()))
    return set(str(e.value).split("\n")[0].split())


@pytest.mark.skipif(not Path("/proc/self/environ").exists(), reason="no /proc")
def test_it_starts_without_the_servers_credentials_which_the_server_keeps(monkeypatch: pytest.MonkeyPatch) -> None:
    """Deleting them there is too late: /proc keeps the environment a process was started with. Taking
    them from the server meanwhile would take them from every other thread, and two loads at once would
    put them back in the wrong order."""
    for name in ("MESHY_API_KEY", "GH_TOKEN", "HF_TOKEN"):
        monkeypatch.setenv(name, "x")
    before = dict(os.environ)
    changed: list[bool] = []
    stop = threading.Event()

    def watch() -> None:
        while not stop.is_set():
            if "GH_TOKEN" not in os.environ:
                changed.append(True)

    watcher = threading.Thread(target=watch)
    watcher.start()
    pair = [Isolated(ShowsNames({})) for _ in range(2)]
    loads = [threading.Thread(target=p.load) for p in pair]
    try:
        for t in loads:
            t.start()
        for t in loads:
            t.join(60)
        stop.set()
        for p in pair:
            names = names_of(p)
            assert "HF_TOKEN" in names  # a model fetches its weights
            assert not {"MESHY_API_KEY", "GH_TOKEN"} & names
    finally:
        stop.set()
        watcher.join(10)
        for p in pair:
            p.unload()
    assert changed == [] and dict(os.environ) == before


class Stalls(Plugin):
    name = "stalls"
    task = "mesh"
    licence = "MIT (test)"

    def run(self, job: Job) -> Result:
        raise PluginError("so it is unloaded")

    def unload(self) -> None:
        import signal

        signal.signal(signal.SIGTERM, signal.SIG_IGN)  # as deep inside a library, where no handler runs
        Path(self.options["pid"]).write_text(str(os.getpid()))
        time.sleep(120)


def test_stopping_the_server_ends_an_unload_that_hangs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Its process still holds the GPU: it must be found, though its model is on the way out."""
    pid = tmp_path / "pid"
    q = JobQueue({"stalls": Isolated(Stalls({"pid": str(pid)}))})
    monkeypatch.setattr(q, "stop_s", 20)
    q.submit("mesh", "stalls", {"seed": 1}, {})
    for _ in range(400):
        if pid.exists() and pid.read_text():
            break
        time.sleep(0.05)
    t0 = time.monotonic()
    q.close()
    assert time.monotonic() - t0 < 19
    assert not q.worker.is_alive() and not Path(f"/proc/{pid.read_text()}").exists()


def test_ended_while_it_starts_a_program_it_ends_that_program_too() -> None:
    """The signal comes when the program runs and nobody has noted it yet: here, always."""
    code = """
import os, signal, subprocess
from plugins import _proc
real = subprocess.Popen
def popen(*a, **k):
    p = real(*a, **k)
    os.kill(os.getpid(), signal.SIGTERM)
    return p
_proc.subprocess.Popen = popen
signal.signal(signal.SIGTERM, _proc.on_term)
_proc.execute(["sleep", "61.625"], 60)
"""
    r = subprocess.run([sys.executable, "-c", code], cwd=HERE, capture_output=True, timeout=30, check=False)
    assert (r.returncode, r.stderr) == (143, b"")
    for _ in range(100):
        if subprocess.run(["pgrep", "-f", "sleep 61.625"], capture_output=True, check=False).returncode:
            return
        time.sleep(0.05)
    raise AssertionError("the program was left running")


class Talks(Plugin):
    name = "talks"
    task = "mesh"
    licence = "MIT (test)"

    def load(self) -> None:
        print("10%\r100%")
        print(f"using {os.environ['HF_TOKEN']}", file=sys.stderr)
        print("done")


@pytest.mark.parametrize("token, line", [("hf_fake_token_2", "talks: using …"), ("hf7", "talks: (withheld: it")])
def test_what_it_prints_goes_to_the_servers_log_without_its_token(
    token: str, line: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HF_TOKEN", token)
    lines: list[str] = []
    ended = threading.Event()

    class Keep(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            lines.append(record.getMessage())
            if lines[-1] == "talks: done":
                ended.set()

    log, keep = logging.getLogger("t3d-neural"), Keep()
    level = log.level
    log.setLevel(logging.INFO)
    log.addHandler(keep)
    p = Isolated(Talks({}))
    try:
        p.load()
        assert ended.wait(30)
    finally:
        p.unload()
        log.removeHandler(keep)
        log.setLevel(level)
    assert "talks: 100%" in lines and any(x.startswith(line) for x in lines)
    assert token not in "\n".join(lines)


def test_a_credential_is_found_in_its_parts_and_a_short_one_withholds_the_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgres://me:db-pass%2Fword@db/x")
    monkeypatch.setenv("STORAGE", "AccountName=a;AccountKey=storage-key==;Suffix=x")
    monkeypatch.setenv("USE_AUTH", "1")  # a switch
    clean = _proc.without_credentials
    assert clean("no db-pass/word, db-pass%2Fword or STORAGE-KEY==") == "no …, … or …"
    assert clean("step 1 of 10") == "step 1 of 10"
    monkeypatch.setenv("CACHE_REDIS_URL", "redis://:pw7@cache/0")
    assert clean("refused pw7").startswith("(withheld")
    assert clean("refused pw77") == "refused pw77"


def test_a_failed_job_does_not_tell_a_client_the_servers_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HF_TOKEN", "hf_fake_token_for_a_test")

    class Quotes(Plugin):
        name = "quotes"
        task = "mesh"
        licence = "MIT (test)"

        def run(self, job: Job) -> Result:
            raise PluginError(f"401 for token {os.environ['HF_TOKEN']}: ask for access")

    q = JobQueue({"quotes": Quotes({})})
    try:
        state = q.get(q.submit("mesh", "quotes", {"seed": 1}, {}))
        assert state is not None
        for _ in range(400):
            if state.status == "failed":
                break
            time.sleep(0.02)
        assert state.error == "PluginError: 401 for token …: ask for access"
    finally:
        q.close()
    assert _proc.without_credentials(os.environ["PATH"]) == os.environ["PATH"]
