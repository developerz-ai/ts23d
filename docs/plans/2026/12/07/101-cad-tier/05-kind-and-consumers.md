# 05 — `cadPart`, first consumers, chaining, docs

## Files
| Path | New/changed | Why |
|---|---|---|
| `src/kinds/cad-part.ts` | new | `cadPart(ctx, { request, fallback, onSheet })`: `ctx.neural('cad', request)` → `importGlb` per LOD onto the trim sheet; a cache miss → `fallback(ctx)` (the code-built mesh) |
| `src/kinds/cad-part.test.ts` | new | Beside source |
| `src/kinds/index.ts` | changed | Export |
| `recipes/_parts/flange.ts` | changed | The program for a DN100 PN16 flange (the spike's) with the current lathe body as `fallback` |
| `recipes/parts_catalogue/neural/<key>/` | new | Committed cache entry |
| `recipes/parts_catalogue/out/**`, `recipes/_parts/flange.png` | changed | `bun run shots parts_catalogue`, `bun run parts` |
| `recipes/tiger_1/mantlet-cad.ts` + `recipes/tiger_1/neural/<key>/` | new | Cast mantlet as a filleted solid with ports booleaned out, only if the zimmerit `coatFaces` test still passes; otherwise not shipped, and the PR says why |
| `examples/cad-then-blender.ts` | new | Chain: CAD solid → `blender` step program (`uv` + `bake` + `lods`) with `mesh` = the CAD output hash: tools combined in one asset |
| `.claude/skills/hard-surface-artist/SKILL.md` | changed | When to reach for `cadPart` (fillets, bolt circles, cast/machined parts, STEP imports) and when code is enough |
| `docs/plans/roadmap.md` | changed | New line under M5 after :146, ticked for what shipped |
| `CHANGELOG.md` | changed | `[Unreleased]` Added |
| `README.md`, `llms.txt` | changed | One paragraph: the CAD tier, optional, which tools |

## Depends on
03, 04.

## Change
`cadPart` lives in tier 3 (`kinds`) and imports `neural` (tier 2) through `../neural/index.ts` only. LOD selection: `ctx.lod` picks node `lod<n>` from the one GLB. Never decimate, because the tolerances already chose the triangles. `paint` ops map named face sets to trim-sheet strips, so a flange can show a machined face beside a cast body.

Fallback contract: `fallback` must have the same bbox within 2 %. `cadPart` checks this when both are available (in the recipe test), so an agent without the tool still gets a valid asset.

## Tests
Failure first: a cache miss with no `fallback` → `T3D_NEURAL_MISSING` with the fix "run `bun run t3d neural run <recipe>` with build123d installed (`t3d setup tools cad`), or pass `fallback`". A fallback whose bbox is off by 10 % fails the bbox test. Flange measures (OD, bolt circle, thickness) within ±2 % (`measures` gate). The chain example's test checks that the blender request's `mesh` hash equals the cad output hash.

## Checks
`bun test src/kinds/cad-part.test.ts recipes/parts_catalogue recipes/tiger_1`. `bun run t3d build recipes/parts_catalogue/parts_catalogue.ts --out <tmp>` must pass QA (including `cad`). `bun run t3d shot` and `t3d hero` on it, then **read sheet.png and hero.png**: fillets and chamfers must read and the bolt holes must go through. Run `bun run shots parts_catalogue tiger_1`.

## Docs
Listed in Files. The PR body carries the flange's before/after contact sheets and the record.json excerpt (deviation per LOD).

## Done when
The overview's "Done when" holds. The coordinator runs the full `bun run verify` once, opens the PR, and it merges green.
