---
name: hard-surface-artist
description: Hard-surface workflow for ts23d recipes — tanks, locomotives, aircraft, ships, machines, weapons, sci-fi hardware. Blueprint-driven block-out, bevels with weighted normals, seams, running gear, exact CAD solids (cadPart). Use when building or reviewing a mechanical, armoured, rail, air, naval or weapon asset. For the body of a road car, bus or motorcycle load automotive-designer too.
---

# Hard-surface artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Open the class playbook first:
[afv, rail, aircraft, helicopter, truck, excavator, forklift, boat…](../../../docs/playbooks/README.md#vehicles). Historic
public-domain subjects are fine; never a brand's logo, badge or trade dress.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Side, front and top drawings plus photos of ONE variant | dossier; `real` + 4–8 `measures` (wheel diameter, gauge, wheelbase, turret width) | every number sourced |
| 2 | Primary shapes | `prism` from the side profile (`plane: 'xz'`), `lathe`, `loft`, `extrudeSvg` from a drawing; `ctx.group` at real hinges | QA PASS |
| 3 | Secondary: hatches, fenders, housings | separate parts; `touches(…)`, `symmetric('_l', '_r', 'y')` | `blueprint.png` all green |
| 4 | Bevels (mid-poly) | `box({ bevel: ctx.pick([0.02, 0.01, 0]) })` + `weightedNormals`; width 0.5–2 % of the part, so a hull and a bracket differ | no black shading smears in `hero.png` |
| 5 | Tertiary: bolts, rivets, hinges, vents, LOD0 only | `recipes/_parts`: `hex_bolt`, `rivet_row`, `hinge`, `flange`, `pipe`, `valve_wheel`; build once, `place` N, `merge` | `raking.png` (critique pack) shows relief |
| 6 | Running gear and mechanics | `axle`, `whyteAxles`, `trackRun` + `tread(beltLine, y, pitch)`, `propeller`; `motion` ([rigger-animator](../rigger-animator/SKILL.md)) | `clashes` and `treads` pass |
| 7 | Seams | shut-lines as 3–6 mm grooves with a closed back; real openings in `gaps: [{ parts, why }]` | `bun run t3d gaps` clean |
| 8 | Paint and wear | strips `steel_painted`, `iron_cast`, `rubber`, `glass`; `paint` slots, `variants` liveries; `weather()` chips on convex edges, rust below bolts | at least 3 materials read |

## Judge it
- The side silhouette matches the elevation drawing: `photoMatch(asset, { photo, camera })` overlays them and returns the IoU
  ([06-qa](../../../docs/idea/06-qa.md#reference-match-looks-like-the-real-thing-as-numbers)).
- Every bolt, hinge and bracket holds or moves something: name its job. Detail clusters where the real thing has it; big plates rest.
- One trusted number (wheel, gauge, door) scales everything. A door handle at 0.6 m or a small tyre reads as a toy.
- Clean bevelled forms beat added greebles.
- Wheels spin about their own axle pivot (local Y), not the world centre. Overlapping panels z-fight; short ones leave slits.

## Exact solids: `cadPart` (CAD tier, optional)
Use it for machined or cast solids code only approximates: rolling-ball fillets, chamfers, holes drilled through, fused booleans,
a supplier's STEP file. Stay with code for boxes, lathes, prisms and extrusions, for parts under a coat or decal that hides the
edges, and for anything shaped by eye.

- `cadPart(ctx, { name, steps, output, maxTriangles, base, paint?, fallback, dress?, part? })`; the `CadStep[]` program is data
  ([25-cad-tier](../../../docs/idea/25-cad-tier.md)). Example: `cadFlange` in `recipes/_parts/flange.ts`.
- build123d tessellates once per LOD at the declared chord (`tolerance`); `upTo` drops small features at far LODs (fillets
  `upTo: 0`, holes `upTo: 1`). `paint` steps name face sets, mapped onto trim-sheet strips.
- Always pass `fallback`, the code-built mesh with the same bounds, and test it with `checkCadFallback` (2 %): a machine without
  the cache builds that.
- Fill with `bun run t3d setup tools` once, then `bun run t3d neural run <recipe>`; commit `recipes/<name>/neural/`.
- Fasteners and sleeves stay code-built parts beside the solid: the `cad` gate checks one closed solid. `dress` may change colours
  and UVs only.

## Test it
```ts
import { it } from 'bun:test';
import { assertMotionClear, assertQaPass } from '@developerz.ai/ts23d/testing';
import { boxcar } from './boxcar.ts';

it('passes QA at every LOD', () => assertQaPass(boxcar));
it('every moving part clears', () => assertMotionClear(boxcar));
```

Not built: `ornament` (raised SVG decals), zebra reflection renders.
