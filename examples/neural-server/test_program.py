"""The program whose version names the cached result is the program that makes the result."""

from __future__ import annotations

import os
import re
from pathlib import Path

import pytest

from plugins._program import Program
from plugins.base import Job, PluginError
from plugins.tool_cli import Gltfpack

VERSION = re.compile(r"gltfpack (\S+)")


def put(path: Path, version: str, mode: int = 0o755) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    new = path.with_name("new")
    does = f'case "$*" in *out.glb*) printf glTF > out.glb;; *) echo "gltfpack {version}";; esac'
    new.write_text(f'#!/bin/sh\necho "$0" >> "{path.parent}/calls"\n{does}\n')
    new.chmod(mode)
    new.replace(path)
    return path


def job(work: Path) -> Job:
    work.mkdir()
    mesh = {"sha256": "a" * 64, "mime": "model/gltf-binary"}
    return Job("j", "meshopt", "gltfpack", {"seed": 1, "mesh": mesh}, {"a" * 64: b"glTF"}, work)


def test_a_relative_path_is_the_same_file_in_the_directory_of_a_job(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    exe = put(tmp_path / "bin/gltfpack", "1.1")
    monkeypatch.chdir(tmp_path)
    p = Gltfpack({"exe": "bin/gltfpack"})
    assert p.available() is None and p.version() == "1.1"
    assert p.run(job(tmp_path / "job")).outputs[0].data == b"glTF"
    assert (tmp_path / "bin/calls").read_text().split() == [str(exe)] * 2  # the version, the job
    # So is every other path of a profile, and one that PATH gives.
    assert p.option_path("exe") == exe and p.option_path("no") is None
    monkeypatch.setenv("PATH", f"bin{os.pathsep}{os.environ['PATH']}")
    assert Program("gltfpack").path == str(exe)


def test_a_name_is_looked_up_once_past_files_that_cannot_be_executed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    put(tmp_path / "first/gltfpack", "0.1", 0o644)
    exe = put(tmp_path / "second/gltfpack", "1.2")
    dirs = [str(tmp_path / d) for d in ("first", "second")]
    monkeypatch.setenv("PATH", os.pathsep.join([*dirs, os.environ["PATH"]]))
    p = Program("gltfpack")
    assert (p.path, p.version([], VERSION)) == (str(exe), "1.2")
    (tmp_path / "first/gltfpack").chmod(0o755)  # it would win a second look
    assert p.version([], VERSION) == "1.2"


def test_another_file_at_its_path_is_refused_whatever_version_it_says(tmp_path: Path) -> None:
    exe = put(tmp_path / "bin/gltfpack", "1.1")
    p = Gltfpack({"exe": str(exe)})
    listed = p.weights_sha256()
    assert p.weights_sha256() == listed
    put(exe, "1.1")
    with pytest.raises(PluginError, match="changed after this server started: restart the server"):
        p.weights_sha256()
    exe.unlink()
    with pytest.raises(PluginError, match="is gone"):
        p.weights_sha256()


def test_dots_after_a_link_lead_to_where_the_system_goes(tmp_path: Path) -> None:
    put(tmp_path / "gltfpack", "6.6")
    put(tmp_path / "else/gltfpack", "1.4")
    (tmp_path / "else/bin").mkdir()
    (tmp_path / "link").symlink_to(tmp_path / "else/bin")
    assert Gltfpack({"exe": f"{tmp_path}/link/../gltfpack"}).version() == "1.4"


def test_one_that_is_not_there_says_so(tmp_path: Path) -> None:
    p = Gltfpack({"exe": str(tmp_path / "no")})
    assert "gltfpack not found" in str(p.available())
    with pytest.raises(PluginError, match="is not an executable"):
        p.version()
