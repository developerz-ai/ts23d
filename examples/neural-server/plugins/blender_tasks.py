# SPDX-License-Identifier: GPL-2.0-or-later
"""Blender tool tasks (cloth, rig, fracture, groom, blender steps) as server plug-ins: the PRIMARY Blender path.

Runs the same task scripts as ts23d's blenderAdapter (examples/blender/tasks/*.py), one of three ways,
first match wins (profile table `[plugins.blender-cloth]` etc.):
  blender = "/path/to/blender"   a Blender app, headless (--factory-startup, -t 1, exit code 3)
  python  = "~/.ts23d/venv-bpy/.venv/bin/python"   an env with `pip install bpy` (pinned LTS + its Python)
  (neither)                      this server's own Python, when bpy is installed in it
Every way writes job.json beside the inputs and reads report.json, exactly like the TS adapter.
weights_sha256 = sha256(Blender version + the task's script bytes): an upgrade is a new cache key
(jobs.py refuses a result once the version is not the one the server listed). The scripts are read
once and each job runs a copy of those very bytes: an edit counts from the next start of the server.
Outputs: 'own' — "What you create with Blender is your sole property" (blender.org/about/license);
these scripts call bpy, so they are GPL-2.0-or-later like Blender.
Each job is a program of its own, whichever way: Blender keeps one scene per process, and a step
program's `script` step is code, which must not run in the server or start with its credentials.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import sys
from pathlib import Path

from plugins import _proc
from plugins.base import Job, Output, Plugin, PluginError, Result

BLENDER_DIR = Path(__file__).resolve().parents[2] / "blender"
EXT = {"model/gltf-binary": "glb", "image/png": "png", "application/json": "json"}
LICENCE = 'own (Blender licence: "What you create with Blender is your sole property"; scripts GPL-2.0-or-later)'
VERSION_EXPR = "import bpy; print('Blender', bpy.app.version_string)"


class _BlenderTask(Plugin):
    licence = LICENCE
    vram_gb = 0.0
    _probed: tuple[object, str] | None = None

    def _route(self) -> tuple[str, Path | None]:
        if self.option_path("blender"):
            return "blender", self.option_path("blender")
        if self.option_path("python"):
            return "python", self.option_path("python")
        return "python", Path(sys.executable) if importlib.util.find_spec("bpy") else None

    def available(self) -> str | None:
        route, exe = self._route()
        if exe is None:
            return "no bpy here: pip install bpy (matching Python), or set `python`/`blender`"
        if not os.access(exe, os.X_OK):
            return f"{route} '{exe}' is not an executable"
        return None

    def _version(self) -> str:
        """What Blender says it is, asked again only when another file is at its path."""
        route, exe = self._route()
        if exe is None:
            raise PluginError(f"{self.name}: {self.available()}")
        stats = (os.lstat(exe), os.stat(exe))
        file = [(str(exe), s.st_dev, s.st_ino, s.st_size, s.st_ctime_ns) for s in stats]
        if self._probed is None or self._probed[0] != file:
            self._probed = (file, self._ask_version(route, exe))
        return self._probed[1]

    def _ask_version(self, route: str, exe: Path) -> str:
        args = (
            [str(exe), "--factory-startup", "-noaudio", "--version"]
            if route == "blender"
            else [str(exe), "-I", "-c", VERSION_EXPR]
        )
        out = _proc.execute(args, 120).stdout
        line = next((ln for ln in out.splitlines() if ln.startswith("Blender ")), "")
        if not line:
            raise PluginError(f"{self.name}: {exe} printed no Blender version")
        return line[len("Blender ") :].strip()

    def _scripts(self) -> dict[str, bytes]:
        """The task's scripts by their path in BLENDER_DIR, read once: the bytes hashed are the bytes
        run. Among the options, so that a child process of this plug-in (`isolate = true`) has them."""
        if "_scripts" not in self.options:
            paths = [
                BLENDER_DIR / "ts23d_job.py",
                BLENDER_DIR / "tasks" / "common.py",
                BLENDER_DIR / "tasks" / f"{self.task}.py",
                *self._step_scripts(),
            ]
            self.options["_scripts"] = {str(p.relative_to(BLENDER_DIR)): p.read_bytes() for p in paths}
        return self.options["_scripts"]

    def _step_scripts(self) -> list[Path]:
        """More scripts the task imports: every one, or an edit would keep the old cache key."""
        return []

    def weights_sha256(self) -> str | None:
        h = hashlib.sha256(f"blender {self._version()}\n".encode())
        for script in self._scripts().values():
            h.update(script)
        return h.hexdigest()

    def run(self, job: Job) -> Result:
        work = job.workdir
        files = {}
        for sha, data in job.inputs.items():
            mime = next(
                (
                    r.get("mime", "")
                    for f in ("garment", "body", "mesh", "guides", "program", "skeleton")
                    for r in job.input_refs(f)
                    if r.get("sha256") == sha
                ),
                "",
            )
            name = f"in-{sha[:16]}.{EXT.get(mime, 'bin')}"
            (work / name).write_bytes(data)
            files[sha] = name
        spec = {"contract": "t3d-blender/1", "task": job.task, "request": job.request, "inputs": files}
        (work / "job.json").write_text(json.dumps(spec))
        # `tasks` is a package of the job's own, whatever else is named so where this Blender looks.
        for path, script in {"tasks/__init__.py": b"", **self._scripts()}.items():
            to = work / "scripts" / path
            to.parent.mkdir(parents=True, exist_ok=True)
            to.write_bytes(script)
        entry = str(work / "scripts" / "ts23d_job.py")
        route, exe = self._route()
        head = (
            [
                str(exe),
                "-b",
                "--factory-startup",
                "-noaudio",
                "-t",
                str(int((job.request.get("params") or {}).get("threads", 1))),
                "--python-exit-code",
                "3",
                "--python",
                entry,
            ]
            if route == "blender"
            else [str(exe), "-I", entry]
        )
        cmd = [*head, "--", str(work / "job.json")]
        job.log.append(" ".join(cmd))
        r = _proc.execute(cmd, float(self.options.get("timeout_s", 600)), cwd=work)
        if r.returncode != 0 and not (work / "report.json").exists():
            tail = "\n".join((r.stdout + r.stderr).splitlines()[-40:])
            raise PluginError(f"{self.name}: blender exited {r.returncode}:\n{tail}")
        return self._outputs(work)

    def _outputs(self, work: Path) -> Result:
        try:
            report = json.loads((work / "report.json").read_text())
        except (OSError, ValueError) as e:
            raise PluginError(f"{self.name}: no readable report.json ({e})") from e
        if not report.get("ok"):
            raise PluginError(f"{self.name}: {report.get('error', 'report says not ok')}")
        listed = self._version()
        ran = str(report.get("blender", listed))
        if ran.split(" ")[0] != listed.split(" ")[0]:  # bpy upgraded inside one Python, whose file stays
            raise PluginError(f"{self.name}: this ran on Blender {ran}, listed as {listed}: restart the server")
        outs = []
        for o in report.get("outputs", []):
            name = str(o.get("file", ""))
            if "/" in name or name.startswith("."):
                raise PluginError(f"{self.name}: report names output '{name}'")
            outs.append(Output(str(o.get("mime", "")), (work / name).read_bytes()))
        return Result(outs)


class BlenderCloth(_BlenderTask):
    name = "blender-cloth"
    task = "cloth"


class BlenderRig(_BlenderTask):
    name = "blender-rig"
    task = "rig"


class BlenderFracture(_BlenderTask):
    name = "blender-fracture"
    task = "fracture"


class BlenderGroom(_BlenderTask):
    """Guide curves on a scalp → child hair curves (bundled CC0 hair node groups) → lock cards."""

    name = "blender-groom"
    task = "groom"


class BlenderSteps(_BlenderTask):
    """An ordered step program (t3d-blender-steps/1) on a mesh → GLB with lod0..2 + a JSON report.

    The bake step uses the GPU when Cycles finds one: run it while no model is resident.
    """

    name = "blender-steps"
    task = "blender"

    def _step_scripts(self) -> list[Path]:
        steps = (BLENDER_DIR / "tasks" / "steps").glob("*.py")
        return sorted(p for p in steps if not p.name.startswith("test_"))
