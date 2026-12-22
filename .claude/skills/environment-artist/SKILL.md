---
name: environment-artist
description: Workflow for ts23d assets composed of many pieces — streets, yards, dioramas, city blocks from OpenStreetMap, terrain, forests and snap-together modular kits. Grid block-out, reuse with seeds, tiling at true scale, instancing, scene budgets. Use when building a scene, kit, terrain or anything that places many assets. A single building belongs to architect, a single object to prop-artist.
---

# Environment artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Playbooks:
[buildings](../../../docs/playbooks/README.md#buildings-and-infrastructure), [nature](../../../docs/playbooks/README.md#nature). A scene here is a
GLB the engine places, never a level: no spawn rules, navmesh or game logic.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Brief: era, climate, story, mood; real places for scale | dossier | one paragraph and scale references |
| 2 | Block-out on a grid, human scale first | `box` / `mass`; grid constant (0.5 or 1 m) stated in the dossier | the 1.8 m figure reads right on `blueprint.png` |
| 3 | Kit list: what repeats | one `defineAsset` or `definePart` per piece; pivot at a grid corner | every footprint and height is a multiple of the grid |
| 4 | Hero pieces: the 1–3 things the eye lands on | own recipes; `ctx.use(hero, { prefix, at })` | they read in `hero.png` |
| 5 | Surfaces at true scale | `tiled`, `mass` courses, `opening`, `facade` | a brick course is about 75 mm |
| 6 | Terrain and planting | `heightfield` / `terrainGrid` + `hydraulicErosion`, `thermalErosion`, `terrainColor`; `tree` / `trees` presets | slopes read, trees stand on the ground |
| 7 | Dressing | `ctx.use(asset, { prefix, at, seed })`, `ctx.rng.fork('props')`, `place` + `merge` | no identical neighbours: seed, yaw and wear differ |
| 8 | Wear | `weather()`, `grime({ ground, zones })`, nature strips | it follows water, feet and traffic |
| 9 | Scale | drop whole layers (windows, props) at LOD2; `sceneBudgetFindings(stats, placements, budget)` | no `T3D_SCENE_BUDGET`; skyline holds |
| 10 | Composition | `hero: { eye, target, fovDeg }` recorded in the recipe | a focal piece, leading lines, calm ground |

## Real places
1. `bun run data osm --bbox <…> --name <…> --out recipes/<name>/data/<file>.json` once: the extract is pinned and builds stay offline
   ([23-real-data](../../../docs/idea/23-real-data.md)).
2. `readOsm` → `cityBlock(ctx, OSM.buildings, { walls, roof, glass, ground, road, streets })`. Seed per building with `hashId(osmId)`.
3. Credit `OSM.attribution` in `copyright` (ODbL). Tests hold footprint IoU ≥ 0.9 and heights ±5 %. Example: `recipes/city_block`.
4. Terrain from elevation data: `bun run data dem …` → `terrainFromDEM`. Example: `recipes/real_valley`.

## Many copies
Repeated pieces as one mesh × N: `toInstancedGlb({ name, base?, sets })` writes `EXT_mesh_gpu_instancing`; `sceneManifest` counts them. LOD
switches by projected height: 0.25 and 0.06 of the screen (`LOD_SWITCH`).

## Mistakes
- Detail before the block-out reads at human scale.
- Everything on the grid: let props break it.
- One seed reused: identical trees or houses in a row.
- Odd-sized kit pieces that cannot tile.
- Uniform dirt that ignores gravity and water.
- Guessing a real street instead of pinning it from OpenStreetMap.

Not built: a grid-snap gate (test it: `ruler(compile(piece)).size()` modulo the grid), facade kits on polygon footprints, road-network
grammar, DEM ground under a city block.
