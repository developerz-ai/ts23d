# 018 — Exact CAD solids come from wrapped kernels, tessellated per LOD and committed

Status: accepted
Date: 2026-12-07

## Context
Hard-surface recipes are code-built meshes. Some features are hard to build that way: exact
booleans, rolling-ball fillets, chamfers, threads, lofts and sweeps fused into one watertight shell,
and import of a STEP or IGES file. The only booleans in `src/` are SDF booleans meshed by surface
nets (`src/primitives/sdf-ops.ts`), which are neither exact nor crisp. The owner wants ts23d to wrap
and combine every tool for agents, and CAD kernels are the next one after Blender. Plan 101 slice
01 ([research](../research/cad-kernels.md)) built the same DN100 PN16 flange in build123d 0.14.0
(OCCT 8.0.1) and in FreeCAD 26.3.0 (OCCT 8.0.2). It measured install, time, triangles,
watertightness and determinism on two machines for both kernels; only build123d was also run in a
container.

## Decision
1. **A CAD solid is a model output, not code-built geometry.** A recipe writes a typed CAD step
   program. A wrapped kernel builds the solid and tessellates it once per LOD. The result
   (`out.glb` with `lod0`/`lod1`/`lod2` nodes, plus `report.json`) is cached by `jobKey` and
   committed under `recipes/<name>/neural/<key>/` (ADR 014). The kernel never runs in
   `bun run verify`; the build reads the committed bytes. With no kernel and no cache, the recipe
   builds its code fallback and reports `T3D_NEURAL_MISSING`.
2. **build123d is the primary adapter; FreeCAD (`freecadcmd`) is the second.** Both use the
   `t3d-cad/1` contract (`job.json` in, `report.json` + `out.glb` out, like `t3d-blender/1`).
   FreeCAD is used first for STEP, IGES and FCStd import, and is kept for import whatever the
   measurements say.
3. **Verdict rule.** build123d stays primary unless it fails watertightness, or its kernel time per
   job (building the solid plus tessellating it) is more than 3 times FreeCAD's. Interpreter start
   and kernel import are measured separately: they are paid once per process.
   Measured: both are watertight; kernel time is within 2.5 times (build 0.03 s against 0.035 s;
   meshing 0.013 to 0.065 s against 0.006 to 0.033 s). A whole one-job process takes 1.7 s against
   0.27 s, because importing build123d costs 1.45 s. So build123d stays primary. Today each `cad`
   job spawns its own process and pays that import; running all `cad` jobs of one `neural run`
   in one Python process is deferred (planned in `docs/plans/roadmap.md`).
4. **LODs are tolerances, and features are LOD-gated in the program.** One solid gets three
   tessellations, each set by a declared `tolerance: { lod0, lod1, lod2 }` (chord in metres and an
   angle in radians). Default for a hard-surface prop: 0.5 mm / 0.5 rad, 2 mm / 0.8 rad,
   5 mm / 1.05 rad. A step may declare `upTo` a LOD, so small fillets, chamfers and holes are not
   built at coarse LODs. On the flange, coarser tolerances stop paying off near 700 triangles (534 at
   10 mm / 1.57 rad); only gating reaches a LOD2 budget (156 triangles). Nothing is decimated
   (CLAUDE.md, ADR 011).
5. **Job scripts follow four meshing rules.** Model in millimetres and write metres. Mesh with
   absolute deflection on one thread (`BRepMesh_IncrementalMesh(shape, chord_mm, False, angle,
   False)`). Clear the cached triangulation before each LOD (`BRepTools.Clean_s`). Pin every
   timestamp written to an export.
6. **The model id hashes the kernel and its version** (OCCT included) and the job scripts
   (`src/neural/tool-spawn.ts`). The same kernel and script gave identical bytes on AMD and Intel,
   on glibc 2.39 and 2.41, and on Python 3.12.3 and 3.12.16 (FreeCAD: on both machines; the
   container run was build123d only). Different kernels, or a changed script, give different
   bytes, so any of those changes gives a new model id and a new job key. A committed entry still
   answers its request (the cache looks up by request), so old bytes never change silently and new
   ones come only from a deliberate re-run.
7. **One material.** The tessellation is imported with `importGlb` `onSheet` as vertex colour on the
   shared trim sheet. Per-face colour comes from faces the program names; build123d's per-face
   vertices carry the face ids. No texture set, so ADR 016 does not apply.
8. **Licences stay outside `src/`.** The Python job scripts ship under `examples/cad/`. They are
   spawned, never imported. The library stays zero-dependency and MIT. A `cad:*` job takes one
   `cpu` queue token (ADR 017).

## Alternatives considered
- **FreeCAD as primary** — why not: a 2.8 GB AppImage against a 0.8 GB `uv` venv; its Python API
  is document-centred and harder for an agent to write correctly; its kernel work is no faster
  within the 3× rule. Its faster process start (0.27 s against 1.7 s for a one-job process) is the
  cost accepted for now; running a run's jobs in one process (deferred, see decision 3) would
  remove most of it.
- **CadQuery** — why not: it runs on the same OCP wheels as build123d, so it adds no capability.
  build123d's builder API is the one the plan's step program maps onto.
- **A TypeScript B-rep kernel or OCCT compiled to WebAssembly in the library** — why not: it would
  break zero runtime dependencies (ADR 005) and put a large LGPL binary into `src/`. Committed
  outputs already make builds offline.
- **Run the kernel in the gate** — why not: the gate must not need an 800 MB Python stack, and
  CI must build from committed bytes (ADR 014).
- **One fine tessellation, decimated for LOD1 and LOD2** — why not: code-built and program-built
  geometry is LOD-gated, never decimated. A coarser tolerance is a recipe choice.
- **build123d's default `tessellate`** — why not: its deflection is relative to edge size, so the
  chord is not a length, and it meshes in parallel. Both were stable in the spike, but absolute
  serial meshing costs nothing and is what a declared tolerance means.

## Consequences
- An agent can declare exact fillets, booleans and STEP imports and gets watertight, 2-manifold
  meshes. Both kernels close every B-rep face boundary exactly.
- Checks on CAD meshes must weld at 10 µm or finer. `src/primitives/closed.ts` welds at 0.1 mm,
  which reported 45 false non-manifold edges on a fine tessellation.
- Upgrading build123d, OCP or FreeCAD, or editing a job script, changes the model id, so a new run
  would write new entries; the committed ones keep answering their requests. To regenerate one,
  delete `recipes/<name>/neural/<key>/` and run `t3d neural run`.
- The OCP wheel needs `libGL.so.1` even in its `novtk` build; the doctor reports it.
- Code: shipped in plan 101 slices 02 to 05 (`docs/plans/2026/12/07/101-cad-tier/`); one Python
  process per `neural run` and threads remain planned.
