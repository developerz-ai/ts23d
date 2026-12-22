---
name: material-artist
description: Material and texture workflow for ts23d — trim-sheet strips, procedural tex graphs, CC0 texture sets, palettes, physical albedo and roughness ranges, finishes (clearcoat, sheen, anisotropy), glass and liquid optics, texel density. Use when creating or fixing a material, strip, palette, finish or optics preset, or when a critique scores materials below 8. For dirt and damage on geometry see the weathering doc.
---

# Material artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop). Read [materials](../../../docs/architecture/materials.md) first: sheet layout,
every strip with its values, `defineMaterial`. The idea behind it: [04](../../../docs/idea/04-materials.md). Geometry-driven rust,
chips, moss and dust: [18-weathering](../../../docs/idea/18-weathering.md).

**One trim sheet per asset, tinted by vertex colour.** Search the library strips before making one. An asset maps onto at most 14 custom
materials, one per row (two on one row: `T3D_MATERIAL_CONFLICT`, give one a free `row`); other assets may reuse any row.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Real swatches in neutral light, close and far; measured albedo if there is one | dossier | target values written down |
| 2 | Height first: bricks, planks, scales, strata | `tex.bricks`, `tex.tiles`, `tex.planks`, `tex.cells`, `tex.scales`, `tex.strata`, `tex.pebbles`, `tex.scatter` | the height reads in greyscale |
| 3 | Albedo from height and masks | `tex.colour`, `tex.ramp`, `tex.heightBlend`, `tex.blend`, `tex.noise` | inside the ranges below |
| 4 | Roughness and metal | `tex.material` channels | metal is 0 or 1 |
| 5 | Cavities and edges | `tex.cavity`, `tex.edgeWear` | dirt in crevices, wear on edges |
| 6 | Register | `defineMaterial({ … })`; variants with `materialVariant`, `weathered(from, { wet, wear, age })` | a strip id the recipe can use |
| 7 | Or take a CC0 set | `bun run textures search <words>`, then `bun run textures add <id>`: pins the sha256, prints the `defineMaterial` | credited (`stripCredits`) |
| 8 | Finishes and optics | asset `finishes`, `paint: { body: { colour, clearcoat } }`, `optics: { glass: { ior, … } }` ([02-dsl](../../../docs/idea/02-dsl.md#finishes-and-optics)) | the right `KHR_materials_*` in the GLB |
| 9 | Look at it | on `recipes/material_swatches`, then on the asset: `bun run t3d hero`, `raking.png` | reads as itself, not as plastic |

## Physical ranges
| Property | Range | Check |
|---|---|---|
| Albedo, dielectric | 50–243 sRGB (charcoal 0.04 linear, fresh snow 0.8) | `assertValueRange` (gate band 30–240) |
| Albedo, metal | specular colour 180–250 sRGB, no diffuse | `assertValueRange` |
| Metalness | 0 for paint, rust, dirt, oxide; 1 for clean metal; between only at transitions | masks |
| Roughness | polished 0.05–0.2, worn paint 0.4–0.6, concrete 0.8–0.95 (typical, verify) | `raking.png` |
| IOR | water 1.33, ice 1.31, window glass 1.52 | `optics` |
| Texel density | even across the asset | `assertTexelDensity(asset, [lo, hi])` |
| Tiling, bleed | no seam at the wrap, no neighbour leak in mips | `assertTileable`, `assertNoBleed` |

## Mistakes
- Pure black or white albedo; light baked into the albedo.
- Metalness 0.5 everywhere.
- Three unrelated noises instead of one height driving albedo and roughness.
- One frequency only: flat far away, busy up close. It must read close (grain), mid (pattern) and far (average colour).
- Bricks 40 cm long: pattern scale off the real one.

## Test it
```ts
import { it } from 'bun:test';
import { compile, sheetFor } from '@developerz.ai/ts23d';
import { assertValueRange } from '@developerz.ai/ts23d/testing';
import { garden_wall } from './garden_wall.ts';

it('values are physical', () => {
  assertValueRange(sheetFor(compile(garden_wall)), { strips: ['mossy_brick'] }); // your strip ids
});
```

Not built: emissive texture layer (use `glow` parts), vertex-colour alpha, flipbook textures, HDRI look-dev.
