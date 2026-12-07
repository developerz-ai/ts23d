# 101 — CAD tier: B-rep solids beside Blender

## Goal
A recipe asks for an exact CAD solid (booleans, fillets, chamfers, threads, lofts, sweeps, fused watertight shells, STEP/IGES import) as a typed step program. A wrapped CAD kernel tessellates the solid once per LOD at a declared chord tolerance. The result is committed like any model output and imported as a trim-sheet part. It can be chained into Blender steps or code-built parts in the same asset. A build always uses the committed cache entry when it exists, tool or no tool; only a cache miss selects the code-built fallback.

Owner direction (2026-12-07): ts23d wraps and combines every tool; agents are the users. Decisions below are taken, not open.

## Decisions
| Question | Decision | Why |
|---|---|---|
| Kernel | **build123d** (OpenCascade through OCP wheels) is the primary `cad` adapter; **FreeCAD** (`freecadcmd`) is a second adapter on the same contract, used first for STEP/IGES/FCStd import | build123d: `pip install`, headless, Apache-2.0, a Python API an agent writes well. FreeCAD: broadest importers, LGPL, heavier install. Slice 01 measures both before slice 03 builds them; its verdict rule (01-spike.md) decides the primary, and this row records the outcome: build123d passed watertightness and stayed primary (ADR 018). |
| Contract | `t3d-cad/1`: `job.json` in, `report.json` + `out.glb` (nodes `lod0/lod1/lod2`) out | Mirrors `t3d-blender/1` (src/neural/blender-adapter.ts:178-238). |
| Where it runs | a `cad` task on the neural adapter contract (src/neural/adapter.ts:68-81), cached by `jobKey` (:94-124), committed under `recipes/<name>/neural/<key>/` (ADR 014) | Builds stay offline and byte-deterministic: the kernel never runs in `bun run verify`. |
| LOD | One solid, three tessellations: `tolerance: { lod0, lod1, lod2 }` (chord deviation in metres, plus an angular deflection) | LOD-gate, never decimate (CLAUDE.md, ADR 011): coarser tolerance is a recipe choice, not a reduction pass. |
| Import | `importGlb` with `onSheet` (src/neural/import-glb.ts) → vertex colour on the shared trim sheet; per-face colour from named faces in the program | One material (CLAUDE.md). No texture set, so ADR 016 is not needed. |
| Queue | `cad:*` adapters take one `cpu` token (src/cli/queue/needs.ts:51-55) | OCCT is single-threaded CPU work and needs no new class. |
| Licence | Python job scripts ship under `examples/cad/` (spawned, never imported), like `examples/blender/` | The library stays zero-dependency and MIT-clean. |

## Roadmap
New section line under "M5: Neural adapters and import" in docs/plans/roadmap.md (after the Blender bridge line, :146). The roadmap has no CAD/STEP line yet (falsified below). Slice 05 adds it and ticks the shipped parts.

## Falsified
- "There is a `src/primitives/planned.ts` with CSG/fillet stubs": false. Only the empty src/kinds/planned.ts exists, and nothing calls `notImplemented()` for CAD.
- "The Blender adapter has `T3D_BLENDER_*` codes to copy": false. It uses the shared `T3D_NEURAL_FAILED`, `T3D_NEURAL_OUTPUT_INVALID`, `T3D_NEURAL_MISSING` and `T3D_RECIPE_INVALID` (src/neural/wire.ts:87-89).
- "The roadmap already plans CAD": false. The only mention is a "later" row, "CadQuery/OpenCascade B-rep", at docs/plans/2026/11/15/101-asset-realism-programme/20-blender-adapter.md:30.
- "QA has a watertight gate to reuse": partial. `openEdges` / `nonManifoldEdges` / `windingFlips` (src/primitives/closed.ts:11,31,50) and `crossingPairs` (src/qa/self-intersect.ts:58) exist but feed no gate. There is no mesh-to-solid deviation metric in TS.
- "Mesh booleans exist": false. Only SDF booleans exist (src/primitives/sdf-ops.ts:175-210), meshed by surface nets. They are not exact, and their edges are not crisp.

## Slices
1. [01-spike.md](01-spike.md): build123d vs FreeCAD on the DN100 flange; determinism, triangles, time, install. Writes ADR 018 and the research doc.
2. [02-step-program.md](02-step-program.md): the typed `CadStep[]` program, the request type, field and order checks, error codes.
3. [03-adapters.md](03-adapters.md): `cadAdapter` (build123d) + `freecadAdapter`, `examples/cad/` scripts, doctor, setup tools, queue.
4. [04-cad-gate.md](04-cad-gate.md): `cad` QA gate (watertight, manifold, no self-intersection, winding, deviation ≤ chord × 1.05 from the report).
5. [05-kind-and-consumers.md](05-kind-and-consumers.md): `cadPart(ctx, …)` with a code fallback, the flange then the Tiger I mantlet, a CAD → Blender chain example, docs, skill, roadmap.

Order: 01 → 02 → (03 ∥ 04) → 05. Slices 03 and 04 can run in parallel.

## Done when
- `bun run t3d neural run recipes/parts_catalogue/parts_catalogue.ts` with build123d installed commits a `cad` cache entry for the flange, and `t3d build` passes QA, including the `cad` gate.
- On a machine without build123d, the same recipe builds byte-identically from the committed cache. With the cache deleted, it builds the code fallback and reports `T3D_NEURAL_MISSING`.
- The flange matches DN100 PN16 `measures` within ±2 %, the fillets are visible in `hero.png`, and LOD2 stays within the part's triangle budget.
- `bun run verify` is green. The ADR, roadmap, CHANGELOG, `docs/architecture/errors.md` and the hard-surface-artist skill are updated.

## Risks / open questions
- **Tessellation drift across OCCT versions:** the model id hashes the build123d version, the OCP/OCCT version (FreeCAD: its own and OCCT's) and every script (src/neural/cad-adapter.ts; tool-spawn.ts:138-147), so a kernel-only upgrade gives a new model id and job key, never a silent change (committed entries keep answering their requests; regenerating one means deleting it and re-running). Slice 01 measures whether two machines with the same version give identical bytes. If they don't, that is still acceptable under ADR 014, because outputs are committed and only the tool run is non-deterministic.
- **Vertex-colour detail on large flat CAD faces:** may look plain. Grime and curvature AO are applied after import by the existing passes; slice 05 checks `hero.png`.
- **Zimmerit on the Tiger mantlet** depends on face tests (recipes/tiger_1/tiger_1.ts:151-152). The CAD mantlet must keep face normals that `coatFaces` understands, or the mantlet stays code-built and that is stated.
