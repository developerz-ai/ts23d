# 04 — The `cad` QA gate

## Files
| Path | New/changed | Why |
|---|---|---|
| `src/qa/cad.ts` | new | Gate over parts imported from a `cad` cache entry |
| `src/qa/cad.test.ts` | new | Beside source |
| `src/qa/gates.ts` | changed | Register `cad` in the gate list (:139-165) |
| `src/qa/index.ts` | changed | Export |

## Depends on
02 for the `cad` codes. As shipped: slice 03 typed and writes `record.cad` (src/neural/record.ts), and the gate reads `Part.cad` evidence (`CadEvidence` in src/core/part.ts, set by `cadPart`), so it needs no record schema of its own. It can run in parallel with 03.

## Change
For every part whose source is a `cad` job (the part carries the job key, already recorded by `importGlb` provenance), per LOD:
1. **Watertight:** `openEdges` = 0 and `nonManifoldEdges` = 0 (src/primitives/closed.ts:11,31). Finding `T3D_CAD_OPEN`, fix: "the solid has a gap the kernel tessellated open: check for zero-thickness faces or a failed boolean at step <n>; raise the tolerance only if edges are sliver-thin".
2. **No self-intersection:** `crossingPairs` = 0 (src/qa/self-intersect.ts:58). Finding `T3D_CAD_SELF_INTERSECT`.
3. **Deviation ≤ tolerance:** `record.cad.lods[lod].deviation ≤ request.tolerance[lod].chord × 1.05`. Finding `T3D_CAD_DEVIATION`, fix: "the kernel exceeded its chord tolerance: re-run `t3d neural run`; if it persists, lower the angular deflection".
4. **Winding:** `windingFlips` = 0 (src/primitives/closed.ts:50).

The gate sets explicit finding codes (`T3D_CAD_OPEN`, `T3D_CAD_SELF_INTERSECT`, `T3D_CAD_DEVIATION`, `T3D_CAD_WINDING`), not the generated `findingCode('cad')` = `T3D_QA_CAD`; errorsDoc reads them as quoted codes. Slice 02 adds the four rows to docs/architecture/errors.md, because it owns that file. One threshold everywhere: deviation ≤ chord × 1.05 (`DEVIATION_SLACK`; the kernel samples the deviation, and OCCT measured 1.034× on the flange's fillet torus).

## Tests
Failure first: a fixture mesh with one deleted triangle → `T3D_CAD_OPEN`. Two interpenetrating boxes merged into one shell → `T3D_CAD_SELF_INTERSECT`. A record with deviation just above chord × 1.05 → `T3D_CAD_DEVIATION`, and one at exactly 1.05× passes. A closed box with one reversed face → `T3D_CAD_WINDING`, so the fixtures fail if the winding check is removed. A clean closed box passes. Parts that are not CAD are never checked.

## Checks
`bun test src/qa/cad.test.ts src/qa/gates*.test.ts`, `bun run verify --only typecheck,boundaries,filesize,lint`.

## Docs
Gate row in `docs/architecture/qa.md` (or the gate table the repo uses: find it with `grep -rn "'gaps'" docs/architecture`).

## Done when
The gate is registered, all four findings fire on fixtures, and every existing recipe still passes (no CAD parts yet).
