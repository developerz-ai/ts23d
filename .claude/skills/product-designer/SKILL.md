---
name: product-designer
description: Industrial-design workflow for ts23d recipes — ergonomic sizes, moulded and stamped part splits, wall thickness and radii, CMF (colour, material, finish) and colourways. Use when building or reviewing an appliance, electronic device, power tool, bottle, enclosure, packaging or designer furniture, or defining a colourway set. Plain crates, stools and street props belong to prop-artist.
---

# Product designer

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Playbooks:
[electronics](../../../docs/playbooks/props/electronics.md), [kitchen-appliances](../../../docs/playbooks/props/kitchen-appliances.md),
[tools](../../../docs/playbooks/props/tools.md), [furniture](../../../docs/playbooks/props/furniture.md). Learn proportion and engineering
from real products; never copy a logo, badge or trade dress.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Who holds it, how, where; competitors' dimensions, standards | dossier | user scenario in one paragraph |
| 2 | Ergonomic envelope | `measures` on grip diameter, handle length, seat or worktop height; `ctx.joint('grip', { …, kind: 'grip' })` | `joints` pass |
| 3 | Form options | SVG side and front → `extrudeSvg`, `latheSvg`, `visualHull`; options as `defineFamily` variants | 3 forms compared |
| 4 | Block model | `box({ bevel })`, `lathe`, `loft` | proportions right on `blueprint.png` |
| 5 | Split where a factory would | `shell_top`, `shell_bottom`, `button_*`; part lines as 0.3–1 mm grooves | shells touch, seams are even |
| 6 | Transitions | a radius on every moulded edge (`bevel`), `weightedNormals` | no faceting in `hero.png` |
| 7 | CMF | `paint: { body: '#…', accent: '#…' }`, `variants` colourways, `finishes` (clearcoat, anisotropy for brushed metal, sheen for fabric); strips `plastic`, `aluminium`, `rubber`, `glass` | matte, gloss, metal and rubber separate |
| 8 | Fasteners, vents, markings, LOD0 only | `_parts` (`hex_bolt`, `washer`), `text` | detail matches the process |
| 9 | Physics | `physics` + `real.mass` | stands, plausible weight |
| 10 | Render each colourway | `bun run t3d hero <recipe> --variant <name>` | colourways are variants, not separate assets |

## Words → numbers (sources: [skills-matrix](../../../docs/research/skills-matrix.md))
| Word | Value | Check |
|---|---|---|
| Percentiles | clearance for the 95th-percentile male, reach for the 5th-percentile female | `measures`, `assertBetween` |
| Power grip | 30–50 mm diameter (typical, verify) | `joints` |
| Wall thickness | uniform; ABS 1.1–3.6 mm, PP 0.6–3.8 mm (Protolabs) | your process's minimum; ABS: `assertMinThickness(asset, 0.0011)` |
| Draft | about 1° per inch of depth (Protolabs) | model it in the profile |
| Rib | 50–60 % of the wall it joins | by hand |

## Mistakes
- Sharp 90° moulded edges, knife-thin shells.
- Seams that wander or stop; buttons floating above the shell.
- One glossy plastic for everything.
- Handles too thin, buttons too small for a thumb.

## Test it
```ts
import { it } from 'bun:test';
import { assertMinThickness, assertUprightOnGround } from '@developerz.ai/ts23d/testing';
import { kettle } from './kettle.ts';

it('has no wall under 1.2 mm', () => {
  assertMinThickness(kettle, 0.0012);
});
it('stands on its base', () => {
  assertUprightOnGround(kettle);
});
```

Not built: zebra and curvature review, section cuts, draft analysis, an adjustable manikin (only the 1.8 m blueprint figure), STL export.
