# 04 — The `cad` QA gate

## Files
| Path | New/changed | Why |
|---|---|---|
| `src/qa/cad.ts` | new | Gate over parts imported from a `cad` cache entry |
| `src/qa/cad.test.ts` | new | Beside source |
| `src/qa/gates.ts` | changed | Register `cad` in the gate list (:139-165) |
| `src/qa/index.ts` | changed | Export |

## Depends on
02 (the record shape is typed there; this slice reads `record.cad` through a fixture). It can run in parallel with 03.

## Change
For every part whose source is a `cad` job (the part carries the job key, already recorded by `importGlb` provenance), per LOD:
1. **Watertight:** `openEdges` = 0 and `nonManifoldEdges` = 0 (src/primitives/closed.ts:11,31). Finding `T3D_CAD_OPEN`, fix: "the solid has a gap the kernel tessellated open: check for zero-thickness faces or a failed boolean at step <n>; raise the tolerance only if edges are sliver-thin".
2. **No self-intersection:** `crossingPairs` = 0 (src/qa/self-intersect.ts:58). Finding `T3D_CAD_SELF_INTERSECT`.
3. **Deviation ≤ tolerance:** `record.cad.lods[lod].deviation ≤ request.tolerance[lod].chord × 1.05`. Finding `T3D_CAD_DEVIATION`, fix: "the kernel exceeded its chord tolerance: re-run `t3d neural run`; if it persists, lower the angular deflection".
4. **Winding:** `windingFlips` = 0 (src/primitives/closed.ts:50).

The gate code names follow `findingCode(gate)` (scripts/conventions.ts errorsDoc reads them). Add the three codes to docs/architecture/errors.md through the coordinator, because slice 02 owns that file.

## Tests
Failure first: a fixture mesh with one deleted triangle → `T3D_CAD_OPEN`. Two interpenetrating boxes merged into one shell → `T3D_CAD_SELF_INTERSECT`. A record with deviation 2× its chord → `T3D_CAD_DEVIATION`. A clean closed box passes. Parts that are not CAD are never checked.

## Checks
`bun test src/qa/cad.test.ts src/qa/gates*.test.ts`, `bun run verify --only typecheck,boundaries,filesize,lint`.

## Docs
Gate row in `docs/architecture/qa.md` (or the gate table the repo uses: find it with `grep -rn "'gaps'" docs/architecture`).

## Done when
The gate is registered, all four findings fire on fixtures, and every existing recipe still passes (no CAD parts yet).
