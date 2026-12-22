---
name: prop-artist
description: Prop workflow for ts23d recipes — one trusted dimension, construction logic, 3–6 materials, wear with a cause, tight LOD budgets, reused parts. Use when building or reviewing a small or medium everyday object such as a crate, barrel, pallet, chair, table, lamp, tool, sign, instrument or historic weapon. For a designed product with ergonomics, moulded shells or colourways load product-designer.
---

# Prop artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Playbooks:
[props](../../../docs/playbooks/README.md#interiors-and-props), [street-furniture](../../../docs/playbooks/buildings/street-furniture.md).
Original designs in the class; never a brand's mark or trade dress.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | One variant: product sheet or standard, photos front, side, 3/4, details, worn examples | dossier (EUR pallet, ISO 668 container…) | numbers sourced |
| 2 | One trusted number: seat 0.45 m, pallet 1.2 × 0.8 m, door handle 1.0 m | `real` + `measures` on it | within ±2 % |
| 3 | Block-out | `box`, `lathe` (barrels, bottles), `prism`, `extrudeSvg` / `latheSvg` from a profile drawing | outline right in `sheet.png` |
| 4 | Construction: how it is made and held together | one part per piece (legs, rails, staves, hoops); `touches`, `noOverlap` | QA PASS |
| 5 | Reuse | `recipes/_parts`: `hinge`, `door_handle`, `hex_bolt`, `seat`, `barrel`, `crate`, `lamp`, `wheel`… | nothing rebuilt that the kit has |
| 6 | LOD0 detail | bevels `ctx.pick([0.004, 0.002, 0])`, screws and nails placed N times | budget met |
| 7 | Materials | library strips (`oak`, `pine`, `wood_painted`, `steel_painted`, `brass`, `rubber`, `plastic`, `leather`, `canvas`), `paint` slots, `finishes` | 3–6 materials read in `hero.png` |
| 8 | Wear | `weather()`: `touched` polish and chips, rust below fasteners; `grime` near the ground; `imperfect()` sag and dents | one coherent story: new, used or abandoned |
| 9 | Hooks | `ctx.socket('handle', { kind: 'interact' })`; lids and doors with `motion` at the hinge | `clashes` pass |

## Judge it
- Budget: hundreds to a few thousand triangles at LOD0, tens to a few hundred at LOD2. The class ceilings in the playbooks are gated.
- Built like the real thing: legs carry the top, hoops bind the staves, screws go into wood.
- The 3/4 view names it without colour: the critique's `silhouette` score. LOD2 keeps that outline: `assertLodSilhouette`.
- Texel density matches the environment it lives in: `assertTexelDensity`.

## Mistakes
- Guessed scale with no trusted number.
- One box with painted-on detail.
- Factory-new surfaces on a prop meant to be lived with.
- Triangles spent where nobody looks at 10 m.

## Test it
```ts
import { it } from 'bun:test';
import { assertQaPass, assertUprightOnGround } from '@developerz.ai/ts23d/testing';
import { stool } from './stool.ts';

it('passes QA at every LOD', () => assertQaPass(stool));
it('stands on its feet', () => {
  assertUprightOnGround(stool);
});
```

Not in the parts kit yet: mirrors, light clusters, stairs, gutters, number plates.
