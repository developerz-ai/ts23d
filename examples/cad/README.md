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
mkdir -p ~/.ts23d/freecad-dl && cd ~/.ts23d/freecad-dl
curl -sSL -o FreeCAD.AppImage https://github.com/FreeCAD/FreeCAD/releases/download/26.3/FreeCAD_26.3-Linux-x86_64.AppImage
chmod +x FreeCAD.AppImage && ./FreeCAD.AppImage --appimage-extract >/dev/null
rm -rf ~/.ts23d/freecad && mv squashfs-root ~/.ts23d/freecad && rm FreeCAD.AppImage
```

Tested on FreeCAD 26.3.0 (OCCT 8.0.2).

## How it runs

| Adapter | Command | Default executable |
|---|---|---|
| `cadAdapter()` | `python -I ts23d_cad_job.py <job.json>` | `~/.ts23d/cad/bin/python`, else `python3` |
| `freecadAdapter()` | `freecadcmd -c "<runpy of ts23d_cad_job.py with job.json>"` | `~/.ts23d/freecad/usr/bin/freecadcmd`, else `freecadcmd` |

Scripts directory: `scriptsDir`, else `T3D_CAD_SCRIPTS`, else this folder of a checkout. The model id
(`cad:build123d@<version>+<scripts sha>`, `cad:freecad@…`) hashes the kernel version (OCCT included)
and every script the backend runs, so an upgrade or an edit is a cache miss, never a silent change.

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
