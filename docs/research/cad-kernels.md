# Research: CAD kernels for ts23d (build123d and FreeCAD on one flange)

**Both kernels build the same DN100 PN16 weld-neck flange as a valid solid (799.015 cm³ in both),
and every tessellation from both is closed and 2-manifold. Each gives byte-identical meshes on two
machines (AMD Ryzen and Intel Haswell), and build123d also in a Debian container (FreeCAD was not
run there), as long as the kernel version and the job script stay the same. The two kernels do
not give the same bytes as each other: they ship different OCCT versions and weld vertices
differently. Kernel work is about 0.03 s to build
and 0.01 to 0.07 s per LOD in both. A full build123d job takes 1.7 s of wall time, against 0.27 s
for FreeCAD. Most of that gap is the 1.45 s it takes to import build123d once per Python process.
Four rules follow from the spike: model in millimetres, mesh with absolute deflection on one
thread, clear the cached triangulation before each LOD, and gate features per LOD. The LOD2 budget
comes from that last rule, because OCCT's mesher has a floor of about 700 triangles on this part.**

Research as of 2026-12-07, for plan 101 (CAD tier), slice 01. Scratch scripts live in
`tmp/cad-spike/` (gitignored); the two modelling scripts are listed in full at the end. Every number
below names the command that produced it. Paths are relative to the repository root unless they
start with `~`.

## 1. Tools and installs

| | build123d | FreeCAD |
|---|---|---|
| Version | build123d 0.14.0 on `cadquery-ocp-novtk` 8.0.1.1.0 (OCCT 8.0.1), numpy 2.5.5, Python 3.12.3 | FreeCAD 26.3.0 (revision 20261203), OCCT 8.0.2, bundled Python |
| Licence | Apache-2.0 (build123d), LGPL-2.1 with exception (OCCT) | LGPL-2.1-or-later |
| Install (no sudo) | `uv venv --python 3.12 ~/.ts23d/cad && uv pip install --python ~/.ts23d/cad/bin/python build123d` | official AppImage, extracted (no FUSE needed), see below |
| Size on disk | 795 MB (local), 769 MB (remote, same lock file) | 767 MB download, 2.8 GB extracted |
| Install time | remote, from the pinned lock: `uv venv` 0.08 s + `uv pip install -r requirements.lock` 2.66 s | download 27.7 s, `--appimage-extract` 4.6 s (local) |
| Headless entry | `~/.ts23d/cad/bin/python job.py` | `~/.ts23d/freecad/usr/bin/freecadcmd job.py` |
| System libraries | the OCP wheel needs `libGL.so.1` even in the `novtk` build: `python:3.12-slim` fails with `ImportError: libGL.so.1` until `apt-get install libgl1` | none beyond the AppImage |

The FreeCAD install that worked, staged so that a failed download, extraction or version check
leaves an existing install alone (`~/.ts23d/freecad/usr/bin/freecadcmd --version` then prints
`FreeCAD 26.3.0 Revision: 20261203`):

```sh
# In a subshell with set -e: any failed step stops before the working install is touched.
(
  set -e
  dl=~/.ts23d/freecad-dl
  rm -rf "$dl" && mkdir -p "$dl" && cd "$dl"
  curl -fsSL -o FreeCAD.AppImage https://github.com/FreeCAD/FreeCAD/releases/download/26.3/FreeCAD_26.3-Linux-x86_64.AppImage
  chmod +x FreeCAD.AppImage && ./FreeCAD.AppImage --appimage-extract >/dev/null   # → $dl/squashfs-root
  squashfs-root/usr/bin/freecadcmd --version | grep 'FreeCAD 26\.3'              # verify the new copy first
  rm -rf ~/.ts23d/freecad.old
  if [ -e ~/.ts23d/freecad ]; then mv ~/.ts23d/freecad ~/.ts23d/freecad.old; fi   # kept until the swap is done
  mv squashfs-root ~/.ts23d/freecad
  rm -rf ~/.ts23d/freecad.old "$dl"
)
```

The build123d lock (51 packages) came from `uv pip freeze --python ~/.ts23d/cad/bin/python >
tmp/cad-spike/requirements.lock`. The same lock was used on the remote box and in the container.

## 2. The part

DN100 PN16 weld-neck flange, after `recipes/_parts/flange.ts` and EN 1092-1. The flange is a
revolved profile: bore Ø 98.04 mm, plate Ø 220 × 20 mm, and a hub that tapers to the Ø 114 mm pipe
at 60 mm. It has eight Ø 18 mm bolt holes on a 180 mm bolt circle (boolean cut), a 3 mm fillet
where the hub meets the plate and a 1 mm chamfer on both outer rim edges. Both tools model it in
millimetres; the spike writes positions in metres.

| Measure | EN 1092-1 / flange.ts | build123d | FreeCAD | How |
|---|---|---|---|---|
| Outside Ø | 220 mm | 220.000 | 220.000 | bounding box X and Y |
| Bolt circle | 180 mm | 180.000 | modelled at 180 | build123d: mean of the eight hole axes (bounding-box centres of the Ø 18 cylinder faces) |
| Plate thickness | 20 mm | 20 (profile) | 20 (profile) | profile input |
| Height | 60 mm | 60.000 | 60.000 | bounding box Z |
| Volume | — | 799.015 cm³ | 799.015 cm³ | `solid.volume` / `Shape.Volume` |
| Valid solid, faces | — | valid, 17 faces | valid, 17 faces | `is_valid` / `isValid()` |

Finding outside this slice: the code-built `flange.ts` places its nuts at `(rn + ro) / 2` =
182.9 mm, not on the 180 mm bolt circle that its header comment states. That is within the ±2 %
`measures` gate, but it does not match the standard.

## 3. Rules the spike found

1. **Clear the cached triangulation before each LOD.** OCCT stores the triangulation on the shape.
   build123d's `Shape.mesh` re-meshes only when `BRepTools.Triangulation_s(shape, tol)` says the
   stored triangulation is coarser than asked for. Going from fine to coarse therefore returns the
   fine mesh three times. Call `BRepTools.Clean_s(shape.wrapped)` before every tessellation. In
   FreeCAD, mesh a `shape.copy()`.
2. **Model and mesh in millimetres.** OCCT's tolerances are absolute in model units. The same
   flange modelled in metres and meshed at 0.1 mm chord gave 28,840 triangles; scaled to
   millimetres and meshed at the same physical chord, it gave 5,112
   (`~/.ts23d/cad/bin/python tmp/cad-spike/scale_probe.py`). The two units agree from 2 mm upwards
   (1,034 each). The job script converts to metres when it writes the mesh, and recipes speak
   metres. The exact cause inside BRepMesh was not isolated.
3. **Absolute deflection, one thread.** build123d's `tessellate` calls
   `BRepMesh_IncrementalMesh(shape, tol, isRelative=True, angle, isInParallel=True)`. With
   relative deflection, the chord is a fraction of each edge's size rather than a length (2,762 /
   1,566 / 896 triangles instead of 5,112 / 2,076 / 1,034 at the three plan tolerances). Call
   `BRepMesh_IncrementalMesh(shape, chord_mm, False, angle, False)` yourself, then read the
   triangulation. Parallel meshing gave identical bytes on 16 threads, 12 threads and in a
   container (§5). Serial meshing costs nothing measurable on parts this size and removes a risk.
4. **Weld at 10 µm or finer in checks.** `src/primitives/closed.ts` welds by position at 0.1 mm
   (`Math.round(x * 1e4)`). On the metre-modelled 0.1 mm tessellation (28,840 triangles), that weld
   merged real vertices: `closed.ts` reported 45 non-manifold edges. `tmp/cad-spike/weld.ts`
   counted 36 non-manifold and 18 collapsed edges at 1e4, and 0 and 0 at 1e5, 1e6 and 1e7. The mesh
   was closed; the check was too coarse.
5. **LOD2 comes from gating features, not from tolerance.** On this part the mesher bottoms out
   near 700 triangles (§4). Dropping the fillet and chamfer at LOD1 and the bolt holes at LOD2
   reaches 156 triangles at LOD2.
6. **Pin what goes into the bytes.** Pass `timestamp=` to `export_step`. Two runs then gave the same
   STEP file (`72d3a28e…`). Small changes to the job script change mesh bytes even when the
   triangle count stays the same. For example, removing a no-op `Part.Solid(...)` rewrap in the
   FreeCAD script changed every model sha. So the model id must hash the script, which plan 101
   already does through `src/neural/tool-spawn.ts`.

## 4. Triangles per tolerance

Command: `~/.ts23d/cad/bin/python tmp/cad-spike/flange.py "" <name:chord_m:angle_rad …>`. The model
is in millimetres, with absolute deflection on one thread. For FreeCAD:
`FC_OUT=tmp/cad-spike/fc FC_STEP=tmp/cad-spike/o/flange.step FC_TOLS="…" ~/.ts23d/freecad/usr/bin/freecadcmd tmp/cad-spike/flange_fc.py`
(`MeshPart.meshFromShape(Shape, LinearDeflection, AngularDeflection, Relative=False)`).

| Chord / angle | build123d tris (verts) | FreeCAD tris (verts) | FreeCAD from STEP |
|---|---|---|---|
| 0.1 mm / 0.3 rad | 5,112 (4,054) | 5,136 (2,552) | 5,136 |
| 0.5 mm / 0.5 rad | 2,076 (1,835) | 2,162 (1,065) | 2,162 |
| 2 mm / 0.8 rad | 1,034 (972) | 1,060 (514) | 1,060 |
| 5 mm / 1.05 rad | 714 (684) | 730 (349) | 730 |

build123d writes separate vertices for each B-rep face, so its meshes have hard edges and every
triangle belongs to exactly one named face. `MeshPart` welds vertices across faces, which halves the
vertex count. To keep face names, the shipped FreeCAD backend (`examples/cad/backend_freecad.py`)
still makes one `MeshPart.meshFromShape` call per LOD, with `Segments=True`: one mesh segment per
B-rep face, sharing boundary nodes. Do not replace it with separate per-face tessellations.

The build123d tolerance sweep below uses the same command with 36 `name:chord:angle` arguments:

| Chord \ angle (rad) | 0.2 | 0.3 | 0.4 | 0.5 | 0.8 | 1.05 |
|---|---|---|---|---|---|---|
| 0.2 mm | 4,828 | 3,780 | 3,038 | 2,806 | 2,356 | 2,356 |
| 0.5 mm | 4,696 | 2,868 | 2,312 | 2,076 | 1,566 | 1,502 |
| 1 mm | 4,696 | 2,762 | 1,936 | 1,700 | 1,226 | 1,098 |
| 2 mm | 4,696 | 2,762 | 1,922 | 1,568 | 1,034 | 906 |
| 5 mm | 4,192 | 2,762 | 1,922 | 1,566 | 896 | 714 |
| 10 mm | 3,496 | 2,426 | 1,856 | 1,514 | 896 | 680 |

At a coarse chord, the angle sets the count. At 2 mm / 0.8 rad the breakdown per face is: the two
flat annuli 188 and 184 triangles (each is pierced by eight holes), the fillet torus 133, and each
hole cylinder 32. Turning off `InternalVerticesMode` and `ControlSurfaceDeflection` in
`IMeshTools_Parameters` changed nothing (`tmp/cad-spike/params_probe.py`).

The next table gates features in the program itself, as a LOD-gated recipe would
(`~/.ts23d/cad/bin/python tmp/cad-spike/lod_gate_probe.py`):

| Program | 0.5 mm / 0.5 | 2 mm / 0.8 | 5 mm / 1.05 | 10 mm / 1.57 |
|---|---|---|---|---|
| full (holes, fillet, chamfer) | 2,076 | 1,034 | 714 | 534 |
| holes, no fillet or chamfer | 1,432 | 804 | 572 | 436 |
| plain revolve | 568 | 260 | 156 | 116 |

For comparison, the code-built `flange.ts` (`bun tmp/cad-spike/closed.ts`, `flange.mesh({}, lod)`):

| LOD | flange.ts with 8 nuts | flange.ts body only (`bolts: 0`) |
|---|---|---|
| 0 | 1,152 | 448 |
| 1 | 384 | 192 |
| 2 | 120 | 120 |

The code body has no bolt holes and no fillet; its lathe uses 32, 16 and 10 segments.

### Recommended defaults, hard-surface prop (largest side about 0.1 to 0.5 m)

| LOD | `tolerance` (chord m, angle rad) | Features | Flange triangles |
|---|---|---|---|
| lod0 | 0.0005, 0.5 | all | 2,076 |
| lod1 | 0.002, 0.8 | fillets and chamfers under 5 mm gated off | 804 |
| lod2 | 0.005, 1.05 | holes under 25 mm gated off | 156 |

For other sizes, scale the chord with the largest side L: lod0 ≈ L/450, lod1 ≈ L/110,
lod2 ≈ L/45. Leave the angles as they are.

## 5. Determinism

Command: `tmp/cad-spike/det.sh <python> <dir>`. It runs `flange.py` once with build123d's defaults
(relative deflection, parallel) and once with absolute deflection on one thread, and prints the
first 16 hex digits of the sha256 of each mesh as little-endian float32 positions followed by uint32
indices, plus the sha of the STEP export. FreeCAD was compared with the same hash over the
`flange_fc.py` output.

| Run | CPU, OS, libc, Python |
|---|---|
| local ×2 | AMD Ryzen 7 5700X3D (16 threads), Ubuntu, glibc 2.39, Python 3.12.3 |
| remote (`ssh workspace`) | Intel Core (Haswell, no TSX) VM, 12 cores, Ubuntu, glibc 2.39, Python 3.12.3; uv binary copied over, venv from the lock |
| container | `docker run python:3.12-slim` (Debian 13.8, glibc 2.41, Python 3.12.16), `apt-get install libgl1`, `pip install -r requirements.lock` |

| Mesh | Tris | local run 1 | local run 2 | remote | container |
|---|---|---|---|---|---|
| build123d absolute, serial, 0.1 mm / 0.3 | 5,112 | `977561c39134a8df` | same | same | same |
| … 0.5 mm / 0.5 | 2,076 | `332e1f2777b94a6a` | same | same | same |
| … 2 mm / 0.8 | 1,034 | `39607bc283700e7c` | same | same | same |
| … 5 mm / 1.05 | 714 | `234f05e257fb06a7` | same | same | same |
| build123d relative, parallel, 0.1 mm / 0.3 | 2,762 | `c1a629e2b929bac8` | same | same | same |
| … 0.5 mm / 0.5 | 1,566 | `0714eb0d453cbc9e` | same | same | same |
| … 2 mm / 0.8 | 896 | `d9a39e0011e81c98` | same | same | same |
| … 5 mm / 1.05 | 680 | `2595a3c5a60e463c` | same | same | same |
| build123d STEP export (timestamp pinned) | — | `72d3a28e204000ad` | same | same | same |
| FreeCAD model, 0.1 mm / 0.3 | 5,136 | `e19bec8983a75034` | same | same | not run |
| … 0.5 mm / 0.5 | 2,162 | `16a7c43515393e2c` | same | same | not run |
| … 2 mm / 0.8 | 1,060 | `d070516ba7989435` | same | same | not run |
| … 5 mm / 1.05 | 730 | `f44f04521ece66f0` | same | same | not run |
| FreeCAD from the build123d STEP, 0.1 mm / 0.3 | 5,136 | `5171922086a52f45` | same | same | not run |
| … 0.5 mm / 0.5 | 2,162 | `637309a6f31a2026` | same | same | not run |
| … 2 mm / 0.8 | 1,060 | `b3e0aca9747a875b` | same | same | not run |
| … 5 mm / 1.05 | 730 | `1c9428990fdec1d4` | same | same | not run |

**Verdict.** With the same kernel version and the same script, build123d produced identical bytes
on all three platforms: two CPU vendors, glibc 2.39 and 2.41, and Python 3.12.3 and 3.12.16.
FreeCAD produced identical bytes on both machines; it was not run in the container, so its
glibc 2.41 and Python 3.12.16 behaviour is unmeasured. The two tools give each other different bytes. That is expected: they use OCCT 8.0.1 and
8.0.2, and FreeCAD welds vertices across faces. The model id has to hash the tool and its version.
That keeps the ADR 014 rule intact: committed outputs are the source of truth, and the kernel never
runs in the gate.

build123d's own `export_gltf` (OCCT's `RWGltf_CafWriter`) also wrote the same bytes twice
(`50c1d3e23095b9e7`, 65,072 bytes, `OUT=… ~/.ts23d/cad/bin/python tmp/cad-spike/gltf_probe.py`).
It writes one mesh with one primitive per B-rep face (17) and records `asset.generator` "Open CASCADE
Technology 8.0".

## 6. Watertightness

Command: `bun tmp/cad-spike/weld.ts 1e5 tmp/cad-spike/o/*.json tmp/cad-spike/fc/*.json` (open edges:
an undirected edge walked a different number of times a→b and b→a; non-manifold: a directed edge
used more than once). Also run: `bun tmp/cad-spike/closed.ts <files>`, which calls `openEdges`,
`nonManifoldEdges` and `zeroArea` from `src/primitives/closed.ts`.

| Mesh set | Open edges | Non-manifold edges | Zero-area triangles |
|---|---|---|---|
| build123d, all 7 tolerances above (millimetre model) | 0 | 0 | 0 |
| FreeCAD model, all 6 | 0 | 0 | 0 |
| FreeCAD from STEP, all 6 | 0 | 0 | 0 |
| build123d, metre model, 0.1 mm (28,840 tris), `closed.ts` (0.1 mm weld) | 0 | 45 (weld artefact, rule 4) | 0 |
| same mesh, `weld.ts` at 1e5, 1e6, 1e7 | 0 | 0 | — |

Both kernels close the B-rep face boundaries exactly: a 0.1 µm weld (1e7) still finds no open edge.

## 7. Time and memory

Warm runs on the local machine, three runs each, `/usr/bin/time -f "%e s %M KB"`:

| Step | build123d | FreeCAD |
|---|---|---|
| Start the interpreter and import the kernel | 1.43 to 1.68 s, 369 MB RSS (`python -c "import build123d"`) | 0.07 s (`freecadcmd -c pass`) |
| Build the solid (revolve, 8 cuts, fillet, chamfer) | 0.025 to 0.031 s | 0.032 to 0.037 s |
| Mesh 0.1 / 0.5 / 2 / 5 mm | 0.065 / 0.033 / 0.018 / 0.013 s | 0.033 / 0.013 / 0.008 / 0.006 s |
| STEP import | — | 0.011 to 0.015 s |
| Whole job, build + 3 LODs | 1.66 to 1.76 s, 399 MB peak (`flange.py o lod0:0.0005:0.5 lod1:0.002:0.8 lod2:0.005:1.05`) | 0.27 to 0.28 s, 135 MB peak (`freecadcmd flange_fc.py`, 3 LODs) |
| First run after install (coordinator, metre model, 28,840-tri LOD0) | 2.3 s, 470 MB | — |

Per job, build123d takes 6.2 times as long as FreeCAD in wall time. Kernel work (build plus meshing)
differs by at most 2.5 times; the rest of the gap is the import. build123d's mesh time includes
converting OCCT nodes into Python `Vector` objects, and FreeCAD's does not. Both are single-threaded
CPU work, which fits the one `cpu` queue token planned in overview.md.

## 8. Consequences for plan 101

- **Slice 02 (program):** steps need an optional `upTo` LOD, so fillets, chamfers and holes can be
  gated off (rule 5). Tolerances are in metres in TypeScript; the job script multiplies by 1,000.
  Defaults are the §4 table.
- **Slice 03 (adapters):** the job script models in millimetres and calls `Clean_s` with an
  absolute, serial `BRepMesh_IncrementalMesh` (rules 1 to 3). It pins the STEP timestamp. Running
  every `cad` job of one `neural run` in a single Python process, so the 1.45 s import is paid
  once, is deferred: as shipped, each job spawns its own process (planned in
  `docs/plans/roadmap.md`). The adapter installs from a lock file and reports `libGL.so.1` as
  missing (`libgl1`). The FreeCAD adapter finds `freecadcmd` under `~/.ts23d/freecad/usr/bin/` and
  keeps face names with one `MeshPart` call per LOD using `Segments=True` (one segment per face). The model id includes the OCCT version (8.0.1 and 8.0.2 here).
- **Slice 04 (gate):** weld at 10 µm or finer, not at `closed.ts`'s 0.1 mm (rule 4); otherwise
  fine CAD meshes fail as non-manifold.
- **Slice 05 (consumers):** reaching a code-flange LOD2 budget (120 triangles) needs feature gating
  (156 with the holes gated off). `flange.ts` puts its nuts on a 182.9 mm circle, not 180 mm.

## 9. Listings

`tmp/cad-spike/flange.py` (build123d):

```python
# Spike: DN100 PN16 weld-neck flange in build123d, tessellated at several tolerances, stats as JSON.
# Usage: python flange.py [outdir] [name:chord_m:angle_rad ...]
# Writes <outdir>/<name>.json ({positions, indices}) per tolerance and <outdir>/flange.step.
# Modelled and meshed in millimetres (OCCT's tolerances are absolute in model units; a metre model
# over-refines at fine chords), positions written in metres. Chords on the command line are metres.
import json, sys, time, hashlib, struct, resource
from build123d import *
from OCP.BRepTools import BRepTools
from OCP.BRepMesh import BRepMesh_IncrementalMesh
import os
# CAD_REL=1: build123d's default relative deflection; CAD_PAR=1: parallel meshing (its default too).
REL = os.environ.get('CAD_REL', '0') == '1'
PAR = os.environ.get('CAD_PAR', '0') == '1'

outdir = sys.argv[1] if len(sys.argv) > 1 else None
tols = {"lod0": (0.0001, 0.3), "lod1": (0.0005, 0.5), "lod2": (0.002, 0.8)}
if len(sys.argv) > 2:
    tols = {a.split(":")[0]: (float(a.split(":")[1]), float(a.split(":")[2])) for a in sys.argv[2:]}

t0 = time.time()
rp, ro, t = 114/2, 220/2, 20.0
rn = rp + (ro - rp) * 0.3
pcd = 180 / 2
prof = [(rp*0.86, 0), (ro, 0), (ro, t), (rn, t), (rp, t + 2*t), (rp*0.86, t + 2*t)]
with BuildPart() as p:
    with BuildSketch(Plane.XZ):
        Polygon(*prof, align=None)
    revolve(axis=Axis.Z)
    with PolarLocations(pcd, 8, start_angle=22.5):
        Hole(radius=9)
    fillet(p.edges().filter_by(lambda e: abs(e.center().Z - t) < 1e-6 and abs(e.radius - rn) < 1e-4 if e.geom_type == GeomType.CIRCLE else False), radius=3)
    chamfer(p.edges().filter_by(lambda e: e.geom_type == GeomType.CIRCLE and abs(e.radius - ro) < 1e-6), length=1)
solid = p.part
build_s = time.time() - t0
holes = [f for f in solid.faces() if f.geom_type == GeomType.CYLINDER and abs(f.radius - 9) < 1e-6]
pcd_mm = sum(2 * (f.bounding_box().center().X**2 + f.bounding_box().center().Y**2) ** 0.5 for f in holes) / max(len(holes), 1)
out = {"relative": REL, "parallel": PAR, "build_s": round(build_s, 3), "volume_cm3": round(solid.volume / 1000, 3), "valid": solid.is_valid,
       "faces": len(solid.faces()), "holes": len(holes), "pcd_mm": round(pcd_mm, 3), "lods": {}}
for name, (chord, ang) in tols.items():
    t1 = time.time()
    BRepTools.Clean_s(solid.wrapped)  # OCCT caches the triangulation on the shape: drop it first
    BRepMesh_IncrementalMesh(solid.wrapped, chord * 1000, REL, ang, PAR)
    verts, tris = solid.tessellate(chord * 1000, ang)  # reuses the triangulation just made
    pos = [c / 1000 for v in verts for c in (v.X, v.Y, v.Z)]
    idx = [i for tr in tris for i in tr]
    raw = struct.pack(f"<{len(pos)}f", *pos) + struct.pack(f"<{len(idx)}I", *idx)
    out["lods"][name] = {"chord_mm": chord * 1000, "angle": ang, "verts": len(verts), "tris": len(tris),
                         "s": round(time.time() - t1, 3), "sha_f32": hashlib.sha256(raw).hexdigest()[:16]}
    if outdir:
        with open(f"{outdir}/{name}.json", "w") as fh:
            json.dump({"positions": pos, "indices": idx}, fh)
bb = solid.bounding_box()
out["bbox_mm"] = [round(bb.size.X, 3), round(bb.size.Y, 3), round(bb.size.Z, 3)]
if outdir:
    export_step(solid, f"{outdir}/flange.step", unit=Unit.MM, timestamp="2026-01-01T00:00:00")
out["rss_mb"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
print(json.dumps(out))
```

`tmp/cad-spike/flange_fc.py` (FreeCAD):

```python
# Spike: the same DN100 PN16 flange in FreeCAD (Part + MeshPart), plus STEP import of the build123d
# export. Run: FC_OUT=<dir> [FC_STEP=<file.step>] freecadcmd tmp/cad-spike/flange_fc.py
# Modelled in mm (FreeCAD's unit); positions written in metres to <dir>/<name>.json.
import json, math, os, time, hashlib, struct, resource
import FreeCAD, Part, MeshPart
V = FreeCAD.Vector

outdir = os.environ.get("FC_OUT")
tols = {"lod0": (0.1, 0.3), "lod1": (0.5, 0.5), "lod2": (2.0, 0.8)}
if os.environ.get("FC_TOLS"):
    tols = {a.split(":")[0]: (float(a.split(":")[1]) * 1000, float(a.split(":")[2])) for a in os.environ["FC_TOLS"].split()}

t0 = time.time()
rp, ro, t = 114 / 2, 220 / 2, 20.0
rn = rp + (ro - rp) * 0.3
pcd = 180 / 2
prof = [(rp * 0.86, 0), (ro, 0), (ro, t), (rn, t), (rp, t + 2 * t), (rp * 0.86, t + 2 * t)]
face = Part.Face(Part.makePolygon([V(x, 0, z) for x, z in prof + prof[:1]]))
solid = face.revolve(V(0, 0, 0), V(0, 0, 1), 360)
for i in range(8):
    a = math.radians(22.5 + i * 45)
    solid = solid.cut(Part.makeCylinder(9, 200, V(pcd * math.cos(a), pcd * math.sin(a), -50)))
circ = lambda e, r: isinstance(e.Curve, Part.Circle) and abs(e.Curve.Radius - r) < 1e-4
solid = solid.makeFillet(3, [e for e in solid.Edges if circ(e, rn) and abs(e.CenterOfMass.z - t) < 1e-6])
solid = solid.makeChamfer(1, [e for e in solid.Edges if circ(e, ro)])
build_s = time.time() - t0


def tess(shape, chord, ang):
    s = shape.copy()  # a fresh copy carries no cached triangulation
    m = MeshPart.meshFromShape(Shape=s, LinearDeflection=chord, AngularDeflection=ang, Relative=False)
    pts, facets = m.Topology
    pos = [c / 1000 for p in pts for c in (p.x, p.y, p.z)]
    idx = [i for f in facets for i in f]
    return pos, idx


def stats(shape, label):
    out = {"valid": shape.isValid(), "volume_cm3": round(shape.Volume / 1000, 3), "faces": len(shape.Faces), "lods": {}}
    bb = shape.BoundBox
    out["bbox_mm"] = [round(bb.XLength, 3), round(bb.YLength, 3), round(bb.ZLength, 3)]
    for name, (chord, ang) in tols.items():
        t1 = time.time()
        pos, idx = tess(shape, chord, ang)
        raw = struct.pack(f"<{len(pos)}f", *pos) + struct.pack(f"<{len(idx)}I", *idx)
        out["lods"][name] = {"chord_mm": chord, "angle": ang, "verts": len(pos) // 3, "tris": len(idx) // 3,
                             "s": round(time.time() - t1, 3), "sha_f32": hashlib.sha256(raw).hexdigest()[:16]}
        if outdir:
            with open(f"{outdir}/{label}_{name}.json", "w") as fh:
                json.dump({"positions": pos, "indices": idx}, fh)
    return out


res = {"freecad": ".".join(FreeCAD.Version()[:3]), "occt": Part.OCC_VERSION, "build_s": round(build_s, 3)}
res["model"] = stats(solid, "fc")
step = os.environ.get("FC_STEP")
if step:
    t2 = time.time()
    imp = Part.read(step)
    res["step_import_s"] = round(time.time() - t2, 3)
    res["step"] = stats(imp, "step")
res["rss_mb"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
print("RESULT " + json.dumps(res))
```
