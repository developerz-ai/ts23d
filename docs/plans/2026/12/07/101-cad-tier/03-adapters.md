# 03 — Adapters: build123d and FreeCAD

## Files
| Path | New/changed | Why |
|---|---|---|
| `src/neural/cad-adapter.ts` | new | `cadAdapter({ exe?, scripts? })`: build123d in a `python3` with OCP; id `cad:build123d@<ver>+<scripts sha>` |
| `src/neural/freecad-adapter.ts` | new | `freecadAdapter({ exe? })`: `freecadcmd`; id `cad:freecad@<ver>+<scripts sha>` |
| `src/neural/cad-scripts.ts` | new | Finds `examples/cad/`, builds argv; `T3D_CAD_SCRIPTS` env var, like blender-scripts.ts:9-39 |
| `src/neural/cad-adapter.test.ts`, `freecad-adapter.test.ts`, `cad-scripts.test.ts` | new | With `fake-tool.ts` (:21-37), never a real kernel |
| `src/neural/index.ts` | changed | Export both adapters and `CadStep`/`CadRequest` |
| `examples/cad/ts23d_cad_job.py` | new | Entry: reads `job.json`, dispatches to a backend, writes `out.glb` + `report.json` |
| `examples/cad/backend_build123d.py`, `examples/cad/backend_freecad.py` | new | One function per `CadStep` op, the same names in both |
| `examples/cad/tessellate.py` | new | Per-LOD tessellation at `tolerance`, named-face groups → GLB node extras, max chord deviation measured and reported per LOD |
| `examples/cad/README.md` | new | Install (venv + `pip install build123d==<pinned>`; FreeCAD version range), licence note |
| `src/cli/doctor-cmd.ts` | changed | Probe both tools (:68, :88-105 pattern) |
| `src/cli/queue/needs.ts` | changed | `cad:` ids take one `cpu` token (:51-55) |
| `src/cli/setup-tools*.ts` (the `t3d setup tools` implementation) | changed | Add a build123d venv recipe; FreeCAD prints the distro or AppImage hint only |

ENV_NAMES in scripts/conventions.ts gets `T3D_CAD_SCRIPTS`. The coordinator makes that edit, because the file is shared.

## Depends on
02.

## Change
Copy the shape of src/neural/blender-adapter.ts:139-238, using `nodeExec`/`checkProc`/`toolModel` from src/neural/tool-spawn.ts:40-147.
- `tasks: ['cad']`. `models()` probes `python3 -c "import build123d; print(build123d.__version__)"` (or `freecadcmd --version`) and returns no model when the tool is absent. When it is missing, `T3D_NEURAL_FAILED` carries the fix: `t3d setup tools cad`, or pass `exe`.
- `run(job)` writes `job.json` with contract `t3d-cad/1`, the program bytes and the input files into a temp dir, spawns the job, and reads `report.json`: `{ ok, outputs: ['out.glb'], lods: { lod0: { triangles, deviation }, … }, error?: { step, message } }`.
- When `report.ok` is false, raise `T3D_CAD_KERNEL` with `step` and the kernel message.
- Output validation goes through src/neural/validate.ts:57-79 (node `lod0`, LOD0 triangle cap). Add a check that `lod1` and `lod2` exist when the request has three tolerances.
- `report.lods` is copied into `record.json` (src/neural/record.ts:19-43 gains an optional `cad` field) so the QA gate reads deviation offline.
- The FreeCAD backend must accept the same program. Ops it cannot do (thread, if the spike shows that) report `T3D_CAD_KERNEL` with "use the build123d adapter for <op>".

## Tests
Failure first: a fake tool writing `report.json` with `ok:false, error:{step:3,…}` → `T3D_CAD_KERNEL` naming step 3. An absent exe → `T3D_NEURAL_FAILED` with the setup fix. A fake that writes a GLB without `lod2` → `T3D_NEURAL_OUTPUT_INVALID`. The model id changes when any script byte changes. `classOfAdapter('cad:build123d@…')` is `cpu`.

## Checks
`bun test src/neural/cad-*.test.ts src/neural/freecad-adapter.test.ts src/cli/queue src/cli/doctor*`, `bun run verify --only typecheck,boundaries,determinism,conventions,filesize,lint`.

One manual run with build123d installed: `bun run t3d neural run` on a scratch recipe calling the flange program. Paste the record.json into the PR.

## Docs
`examples/cad/README.md`; the doctor section in README.md; `docs/architecture/errors.md`, if the adapter text changes the fix lines.

## Done when
Both adapters pass their fake-tool tests. A real build123d run produces a cache entry that `importGlb` loads, and `t3d doctor` reports each tool's state.
