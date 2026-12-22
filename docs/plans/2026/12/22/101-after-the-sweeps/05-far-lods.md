# 05 — What vanishes at LOD2

## Files
`recipes/svg_showcase/**`, `recipes/finish_demo/**`, `recipes/asteroid/**`, `recipes/oak/**`, `recipes/pine/**`.

## Depends on
Nothing.

## Change
| Asset | Seen in the FAR LOD2 panel | Fix |
|---|---|---|
| `svg_showcase` | the inlaid drawings are gone (`svg_showcase.ts:162`), though 706 of 2,000 triangles are free | drawings as flat outlines, coarse tolerance; the lettering may go |
| `finish_demo` | the crate lost its diagonal brace and FRAGILE | brace as one quad a side, lettering as a dark bar |
| `asteroid` ×3 | a smooth pebble of plain facets; a gold seam on one side only | keep the largest crater rims; one seam per side |
| `oak` | LOD1: a third of the limb area stretches the bark over 3× (reported, measure first) | true-scale V on the limbs that remain |
| `pine` | the bole ends in a small ledge (reported, look first) | taper it into the fork |

## Tests
Failure first, per recipe: the named feature exists at LOD2 (part or colour area) and fails on today's mesh. Oak: the share of limb area stretched over 2× stays under 10 %.

## Checks
`bun test recipes/<name>` · `bun run t3d build recipes/<name>/<name>.ts`: QA PASS · `bun run t3d review`, `lods.png` READ at the size it is shown · `bun run shots <name>`.

## Docs
None beyond each README's LOD table.

## Done when
- Silhouette IoU LOD0 ↔ LOD2 at 0.8 or more in every view (`review.json`).
- Blind judging: `lod` at 7.5 or more on all five (today 6.5 to 7.5).
- LOD2 budgets unchanged.
