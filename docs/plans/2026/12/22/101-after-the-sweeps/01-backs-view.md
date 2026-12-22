# 01 — The back-faces view

Our renders draw both sides of a face, engines draw one. The view shows what a player would not see.

## Files
| Path | | Why |
|---|---|---|
| `src/render/backs.ts` | new | the view and its numbers |
| `src/render/backs.test.ts` | new | |
| `src/render/review.ts`, `review.test.ts` | changed | `backs.png` in the pack, numbers in `review.json` |
| `src/render/review-warnings.ts`, `review-warnings.test.ts` | changed | the warning and its limit |
| `src/render/review-prompt.ts` | changed | one checklist line |
| `src/render/index.ts` | changed | export |
| `src/qa/inside-out.ts` | changed | header comment only: the exported material is one-sided |
| `docs/architecture/errors.md`, `docs/idea/06-qa.md` | changed | the code's row, the page |

## Depends on
Nothing.

## Change
- Five sheet views (`VIEWS`, `src/render/sheet.ts`) × three LODs, one contact sheet. Front faces grey, back faces magenta, the worst part's name and share under each panel.
- A pixel counts when its nearest opaque surface is a back face. Winding decides, not normals: that is what an engine culls by.
- Cutouts are left out (exported double-sided). Glass is left out (seen through anyway).
- Two sheets on one another (`doubleSided` on `planar`, `tiled`, `cell`): the front one wins within 0.1 mm.
- Numbers per LOD and view: share of the asset's pixels, and the three worst parts.
- `T3D_REVIEW_BACKS`: warns over 1 % in any view, names part, LOD and view. Fix text: turn the winding, close the shell, or `doubleSided: true`.
- Mirrored parts: use world winding after the bake (`worldParts`), so a mirrored side is not a false alarm.
- `src/render/` may not import `src/qa/` (same tier): the count lives in `render`.

## Tests
Failure first:
- a box with one face turned: warned, and the part is named;
- an open tube seen from its end: its far wall counts;
- a mirrored part: 0 %;
- a `doubleSided` sheet and a leaf card: 0 %;
- a closed box: 0 %, and the same bytes twice.

## Checks
`bun test src/render/backs.test.ts src/render/review.test.ts src/render/review-warnings.test.ts` · `bun run verify --only lint,typecheck,boundaries,docs` · `bun run t3d review recipes/roadster_v10/roadster_v10.ts`, `backs.png` READ.

## Docs
`errors.md` row for the code; for the coordinator, defect row "a face turned away from the eye looks whole in our renders", the review pack's file list.

## Done when
- `roadster_v10_open` warns on its hood at all three LODs; `boulders` and `eiffel_tower` do not warn.
- `t3d review` takes at most 10 % longer on `roadster_v10`.
