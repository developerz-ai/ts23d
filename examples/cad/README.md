# CAD job (`t3d-cad/1`)

Python scripts that ts23d spawns for the `cad` neural task: a typed `t3d-cad-steps/1` program
(`cadRequest` in `src/neural/cad-steps.ts`, ops in [docs/idea/25-cad-tier.md](../../docs/idea/25-cad-tier.md))
becomes one exact B-rep solid per LOD, tessellated at the request's chord tolerance and written as
`out.glb` (nodes `lod0`, `lod1`, `lod2`) plus `report.json`. The library never imports these files;
`cadAdapter` (build123d) and `freecadAdapter` (FreeCAD) in `src/neural/` spawn them. Decisions:
[ADR 018](../../docs/decisions/018-cad-tier.md); measurements: [cad-kernels](../../docs/research/cad-kernels.md).

| File | Job |
|---|---|
| `ts23d_cad_job.py` | entry: reads `job.json`, builds each LOD, writes `out.glb`, then `report.json` |
| `program.py` | runs the program on a backend: mm scaling, `upTo` gates, orientation, patterns, sweeps |
| `cad_select.py` | the edge and face selectors, kernel-neutral |
| `tessellate.py` | per-face meshes → welded closed shell, normals, strips, measured deviation |
| `glb.py` | the glTF 2.0 binary writer (pure Python) |
| `backend_build123d.py` / `backend_freecad.py` | the kernel calls behind each op, same names |
| `requirements.lock` | the pinned build123d environment |

## Install

**build123d (primary).** `t3d setup tools` makes a Python 3.12 venv at `~/.ts23d/cad` and installs
`requirements.lock` (build123d 0.14.0 on `cadquery-ocp-novtk` 8.0.1, about 0.8 GB). By hand:

```sh
uv venv --python 3.12 ~/.ts23d/cad
uv pip install --python ~/.ts23d/cad/bin/python -r examples/cad/requirements.lock
```

The OCP wheel loads `libGL.so.1` even in its novtk build: `sudo apt-get install libgl1` on a bare
Debian or Ubuntu. `t3d doctor` reports both.

**FreeCAD (second adapter; STEP, IGES and FCStd import).** Not installed by setup (a 2.8 GB
AppImage). The adapter looks for `~/.ts23d/freecad/usr/bin/freecadcmd`, then `freecadcmd` on PATH:

```sh
# A subshell with set -e and one command per line (set -e ignores failures inside `a && b`): any
# failed step stops before the working install is touched. Extracts into a fresh staging
# directory and checks the new freecadcmd runs before swapping it in.
(
  set -e
  dl=~/.ts23d/freecad-dl
  rm -rf "$dl"
  mkdir -p "$dl"
  cd "$dl"
  curl -fsSL -o FreeCAD.AppImage https://github.com/FreeCAD/FreeCAD/releases/download/26.3/FreeCAD_26.3-Linux-x86_64.AppImage
  chmod +x FreeCAD.AppImage
  ./FreeCAD.AppImage --appimage-extract >/dev/null                      # → $dl/squashfs-root
  "$dl/squashfs-root/usr/bin/freecadcmd" --version | grep 'FreeCAD 26\.3' # the new copy runs
  rm -rf ~/.ts23d/freecad.old
  if [ -e ~/.ts23d/freecad ]; then mv ~/.ts23d/freecad ~/.ts23d/freecad.old; fi # kept until the swap
  mv "$dl/squashfs-root" ~/.ts23d/freecad
  rm -rf ~/.ts23d/freecad.old "$dl"
)
```

Tested on FreeCAD 26.3.0 (OCCT 8.0.2).

## How it runs

| Adapter | Command | Default executable |
|---|---|---|
| `cadAdapter()` | `python -I scripts/ts23d_cad_job.py job.json` | `~/.ts23d/cad/bin/python`, else `python3` |
| `freecadAdapter()` | `freecadcmd -c "import runpy, sys; sys.argv = [...]; runpy.run_path(...)"` | `~/.ts23d/freecad/usr/bin/freecadcmd`, else `freecadcmd` |

Both run in the job's directory, which holds `job.json`, the inputs and a copy of these scripts
under `scripts/`. `freecadcmd -c` is console mode; FreeCAD runs its one positional argument as
Python when it is not an existing file (as `python -c` does; exit 1 on an exception). It tests the
argument as a path first, so a part between slashes of 255+ bytes would be taken for a file name
and silently not run: the code uses short paths relative to the job directory, and the adapter
refuses code that would not run. A `.py` file argument is no substitute: FreeCAD imports it as a
module, then waits at its console for input.

Scripts directory: `scriptsDir`, else `T3D_CAD_SCRIPTS`, else this folder of a checkout. The model id
(`cad:build123d@<version>+<scripts sha>`, `cad:freecad@…`) hashes the kernel version (OCCT included)
and every script the backend runs, so an upgrade or an edit changes the model id and the job key a
new run writes under. The adapter reads the scripts once, when it first lists its model, and copies
those very bytes into each job's directory: a job never runs an edit its model id does not hash
(a new adapter, e.g. the next `t3d neural run`, picks the edit up). It does not evict committed outputs: the cache answers by request, so an entry
made by older scripts keeps serving its request and `t3d neural run` reports it as cached. To
regenerate one, delete `recipes/<name>/neural/<key>/` (the folder whose `record.json` names the old
model id) and run `t3d neural run recipes/<name>/<name>.ts` again.

Rules the scripts keep (ADR 018): model in millimetres and write metres; mesh with absolute
deflection on one thread; clear the cached triangulation before each LOD; no clocks or randomness
(two runs give the same bytes). The GLB is in glTF's frame (Y up, +Z front); each LOD mesh has one
primitive per paint strip, named in the mesh's `extras.strips` (null: unpainted faces). Faces keep
their own vertices (crisp normals); corners are welded across faces at 1 µm, so the shell is
closed by position. `report.json` (`t3d-cad-report/1`) carries per LOD the triangles, vertices,
measured `deviation` (metres, triangle centroids and edge midpoints to the exact surface), the
declared `chord` and `angle`, and the solid's volume, area and bounds; on failure
`error: { step, op, message }` (kernel messages are in mm).

One process runs one job for now; importing build123d costs about 1.5 s of each.

## Licence

These scripts are MIT, like ts23d. They call build123d (Apache-2.0) and OCCT (LGPL-2.1 with the
OCCT exception), or FreeCAD (LGPL-2.0-or-later), which you install separately. What the kernels make
from your program is yours: outputs are recorded with licence `own`.
