"""The Blender plug-ins against a program that plays Blender: which scripts a job runs, with which
environment, and when a result is refused."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import pytest

from jobs import JobQueue
from plugins import blender_tasks
from plugins.base import Job, Plugin, PluginError
from plugins.blender_tasks import BLENDER_DIR, BlenderCloth, BlenderSteps

# `--version` (or bpy's version) prints `version`; a job keeps what it was run with and `during` runs.
FAKE = """#!/bin/sh
here=$(dirname "$0")
echo run >> "$here/runs"
for a; do last=$a; done
case "$last" in
  *job.json) ;;
  *) echo probe >> "$here/probes"; echo "Blender $(cat "$here/version")"; exit 0;;
esac
work=$(dirname "$last")
sh "$here/during"
cat "$work/scripts/tasks/$(cat "$here/task").py" > "$here/ran"
tr '\\0' '\\n' < /proc/$$/environ | cut -d= -f1 > "$here/names"
printf glTF > "$work/out.glb"
printf '%s' '{"ok":true,"outputs":[{"file":"out.glb","mime":"model/gltf-binary"}]}' > "$work/report.json"
[ -s "$here/report" ] && cat "$here/report" > "$work/report.json"
exit 0
"""


@pytest.fixture()
def fake(tmp_path: Path) -> Path:
    exe = tmp_path / "blender"
    exe.write_text(FAKE)
    exe.chmod(0o755)
    for name, text in {"version": "5.2.4 LTS", "task": "cloth", "during": "", "report": "", "probes": ""}.items():
        (tmp_path / name).write_text(text)
    return exe


def run(p: Plugin, work: Path) -> bytes:
    work.mkdir()
    return p.run(Job("j", p.task, p.name, {"seed": 1}, {}, work)).outputs[0].data


def test_blender_as_a_module_is_a_program_of_its_own_without_credentials(
    fake: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A step program's `script` step is code: not in the server's process, nor started with its keys."""
    monkeypatch.setattr(blender_tasks.importlib.util, "find_spec", lambda _: object())  # bpy is there
    monkeypatch.setattr(blender_tasks.sys, "executable", str(fake))
    for name in ("HF_TOKEN", "GH_TOKEN"):
        monkeypatch.setenv(name, "x")
    (tmp_path / "task").write_text("blender")
    p = BlenderSteps({"isolate": False})
    assert p.available() is None
    assert run(p, tmp_path / "job") == b"glTF"
    names = (tmp_path / "names").read_text().split()
    assert "PATH" in names and not {"HF_TOKEN", "GH_TOKEN"} & set(names)
    assert not {"bpy", "tasks", "tasks.blender"} & set(sys.modules)


def test_no_bpy_and_nothing_set_says_what_to_do(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(blender_tasks.importlib.util, "find_spec", lambda _: None)
    assert "pip install bpy" in str(BlenderCloth({}).available())


def test_a_script_edited_and_put_back_during_a_job_does_not_run(
    fake: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The result is cached under the sha256 of the listed scripts: comparing afterwards would not notice."""
    mine = tmp_path / "scripts"
    for path in ("ts23d_job.py", "tasks/common.py", "tasks/cloth.py"):
        (mine / path).parent.mkdir(parents=True, exist_ok=True)
        (mine / path).write_text(f"# {path} as listed\n")
    monkeypatch.setattr(blender_tasks, "BLENDER_DIR", mine)
    p = BlenderCloth({"blender": str(fake)})
    listed = p.weights_sha256()
    script = mine / "tasks/cloth.py"
    script.write_text("# edited\n")
    assert run(p, tmp_path / "job") == b"glTF"
    script.write_text("# tasks/cloth.py as listed\n")
    assert (tmp_path / "ran").read_text() == "# tasks/cloth.py as listed\n"
    assert p.weights_sha256() == listed


def test_the_version_is_asked_once_and_another_file_is_refused(fake: Path, tmp_path: Path) -> None:
    p = BlenderCloth({"blender": str(fake)})
    listed = p.weights_sha256()
    q = JobQueue({p.name: p}, listed={p.name: listed})
    try:
        for upgrade in (False, False, True):
            if upgrade:
                (tmp_path / "version").write_text("5.2.5 LTS")
                (tmp_path / "new").write_text(FAKE)
                (tmp_path / "new").chmod(0o755)
                (tmp_path / "new").replace(fake)
            state = q.get(q.submit(p.task, p.name, {"seed": 1}, {}))
            assert state is not None
            for _ in range(1000):
                if state.status in ("done", "failed"):
                    break
                time.sleep(0.02)
            assert state.status == ("failed" if upgrade else "done"), state.error
            assert len((tmp_path / "probes").read_text().split()) == 1
        assert "changed after this server started: restart the server" in str(state.error)
    finally:
        q.close()


def test_a_module_upgraded_inside_the_same_python_is_noticed_by_its_report(fake: Path, tmp_path: Path) -> None:
    out = [{"file": "out.glb", "mime": "model/gltf-binary"}]
    (tmp_path / "report").write_text(json.dumps({"ok": True, "blender": "5.3.0", "outputs": out}))
    p = BlenderCloth({"python": str(fake)})
    with pytest.raises(PluginError, match=r"ran on Blender 5\.3\.0, listed as 5\.2\.4 LTS: restart the server"):
        run(p, tmp_path / "job")


def test_the_step_plugin_hashes_every_script_it_runs() -> None:
    """A script left out of the hash could be edited and the old result served for the new code."""
    hashed = set(BlenderSteps()._scripts())
    files = [p.name for p in (BLENDER_DIR / "tasks" / "steps").glob("*.py")]
    steps = {f"tasks/steps/{name}" for name in files if not name.startswith("test_")}
    assert steps and steps <= hashed and "ts23d_job.py" in hashed
    assert not any("test_" in name for name in hashed)
