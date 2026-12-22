# 02 — Faces an engine does not draw

## Files
Recipes, each with its tests and README: `recipes/roadster_v10/**`, `recipes/signal_gantry/**`, `recipes/rts_barracks/**`, `recipes/medieval_arms/**`, `recipes/parts_catalogue/**`, `recipes/_parts/wheel.ts` and its test, `recipes/treasure_chest/**`, `recipes/rts_resource/**`, `recipes/rts_soldier/**`, `recipes/common_octopus/**`, `recipes/water_tower/**`.

## Depends on
01 (its warning is the check).

## Change
| Asset | What is turned or open | Fix |
|---|---|---|
| `roadster_v10_open` | hood liner (`roadster_v10.ts:239`, `thickness: 0`); at LOD2 the hood skin alone | turn the liner; at LOD2 one flat inner sheet, paid for in the engine bay |
| `roadster_v10` | rims, LOD1 and LOD2; body trim and headlamps at LOD0 | turn the winding |
| `signal_gantry` ×2 | far lacing bars are single outward quads (`farLacing`), so the far faces of a post vanish | both sides, paid for with fewer bays |
| `rts_barracks` | broken walls at LOD2 show their inside | close the wall's top and inner face |
| `round_shield` | rim | turn it |
| `parts_catalogue` | `wheel` at LOD2 | fix in `recipes/_parts/wheel.ts` |
| chest, resource, soldier, octopus | straps and hasps, rock, helmet, web | `doubleSided` where it is one sheet, else close |
| `water_tower` | the tub is one open sheet, 0 kg | inner wall and floor, at a stave thickness its README sources or marks ESTIMATE |

Turning a winding costs no triangle. Try that first.

## Tests
Per recipe, failure first: a test on `T3D_REVIEW_BACKS` numbers of the parts above that fails on today's mesh. Water tower: the tank's mass is above 0 and inside the range its README sources.

## Checks
`bun test recipes/<name>` · `bun run t3d build recipes/<name>/<name>.ts`: QA PASS · `bun run t3d review`, `backs.png` and `sheet.png` READ · `bun run shots <name>`.

## Docs
Defect rows for new causes only. The README of the water tower: the tank's weight, sourced.

## Done when
- No asset of this slice is over 1 % in any view at any LOD.
- No budget, tolerance or baseline entry was raised.
- The tank weighs more than 0 kg.
