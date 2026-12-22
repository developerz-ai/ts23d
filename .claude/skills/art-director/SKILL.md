---
name: art-director
description: Keeps several ts23d assets looking like one world — style bible as code (palette roles, scale, wear, budgets), exemplar assets, coherence check, blind critique panels. Use when planning or reviewing a set (fleet, street, faction, bestiary), or when assets look like they come from different games. For one asset load its discipline skill instead.
---

# Art director

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) and its [critique](../author-recipe/SKILL.md#critique). Definitions
of the art words: [16-art-as-text](../../../docs/idea/16-art-as-text.md). The bible is law until amended; an exception is written into
it with its reason. Styles are original: never "in the style of" a named game.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Three words for the look, and the realism level | a style module every recipe imports, like [`recipes/_lib/rts/style.ts`](../../../recipes/_lib/rts/style.ts) | written as code, not prose |
| 2 | Palette with roles and shares (60 / 30 / 10) | `definePalette({ primary, secondary, accent, metal, ground })` | every colour has a role |
| 3 | Scale rules | constants: heads-per-height, door height, grid, wheel size | one module holds them |
| 4 | Materials and wear | allowed strips, `paint` slot names, `finishes`, `weathered(from, { age, wet, wear })` presets, `grime` strength | one wear story per world |
| 5 | Budgets per class | shared `budget` constants; a texel range for `assertTexelDensity` | table in the style module |
| 6 | Exemplars | 1–3 hero assets first; the rest are measured against them | scored by the blind panel below, its fixes done |
| 7 | Production | discipline skill per asset; `defineFamily` for variants; `ctx.use` for composed sets | every asset imports the style module |
| 8 | Enforce | declare the set in [`recipes/sets.ts`](../../../recipes/sets.ts) with `defineStyle` | `bun test recipes/_lib/sets.test.ts` passes and a stray asset fails with `T3D_STYLE_OUTLIER` |
| 9 | Review side by side | `bun run site:dev` (gallery), contact sheets together | same light, value range and wear level |

## What the checks measure
| Check | Measures |
|---|---|
| `coherence(style, compiled)` at LOD1 | palette share (at least 75 % of the area within CIEDE2000 `paletteDeltaE`; lightness forgiven ×2, so shade ramps belong), texel density, bevel width, wear, value key: a robust z above `outlierZ` (3.5) on any of them is `T3D_STYLE_OUTLIER`, naming metric and value |
| `sceneBudgetFindings(stats, placements, budget)` | what a scene costs from street, aerial and overview cameras: unique meshes, instances, draws, on-screen triangles, texture bytes → `T3D_SCENE_BUDGET` |
| `familyMember(WOLF, { family, mass, length, height })` | animals that share one skeleton |
| `bun run t3d critique` | seven criteria 0–10, plus a score calibrated on CC0 game assets. Self-scores more than 1.5 above it, or a panel more than 2.5 above, are inflated |

## Blind panel (flagships, disputed scores)
```sh
bun run golden brief recipes/<name>/<name>.ts    # pack for 3 independent agents; each writes review-<k>.json
bun run golden attest recipes/<name>/<name>.ts   # median → critique.json, reviewer agent-panel
bun run golden baseline <name>                   # after bun run shots: ratchet the calibrated baseline up
```
The panel median decides the flagship floor (8.5; reported, not yet enforced).

## Mistakes
- A style guide in prose only: nothing enforces it and assets drift.
- One reference game as the whole style: it becomes a clone. Use many references, invent the look.
- Mixed realism: photoreal crates beside cartoon characters.
- Each asset inventing its own bevel width, wear strength and palette.
- Generous scores. Each low score must name a recipe change.

Not built: the recipes gate does not run the sets (the test above does); value key is measured on vertex colour, not on the render.
