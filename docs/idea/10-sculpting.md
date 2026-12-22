# 10 — Sculpting with SDF edit lists

**A sculpt here is an ordered list of edits on a distance field, not a mesh you push.** Brushes, booleans and blends stay editable text; sampling happens once, at
the end, at the `resolution` the LOD asks for. So there is no remeshing, no dynamic topology and no retopology to manage.

**For:** busts, rocks, stylised creatures, organic fittings. **Not for realistic animals and people:** they come from an image-to-3D model finished by Blender steps
([model tier](../guides/model-tier.md)). The same Pixal3D wolf read as a wolf when kept whole and did not when shrink-wrapped onto a code body.

## The edit list

```ts
import { defineAsset, fair, hex, sculpt } from '@developerz.ai/ts23d';

const stone = hex('#8d867a');

export const totem = defineAsset({
  name: 'totem',
  kind: 'prop',
  budget: { triangles: [60000, 12000, 2500] },
  build(ctx) {
    const mesh = sculpt({
      color: stone,
      mirror: 'y',
      kernel: 'cubic',
      resolution: ctx.pick([0.012, 0.024, 0.05]),
      edits: [
        { shape: 'roundBox', at: [0, 0, 0.3], size: [0.3, 0.3, 0.6], blend: 0.04 },
        { shape: 'ellipsoid', at: [0, 0, 0.72], size: [0.2, 0.19, 0.22], blend: 0.06 },
        { shape: 'sphere', at: [0.17, 0.07, 0.76], size: 0.035, op: 'subtract', blend: 0.01 },
        { stroke: 'crease', path: [[0.2, 0, 0.62], [0.17, 0.09, 0.64]], radius: [0.03, 0.015], depth: 0.012 },
      ],
    });
    ctx.part('totem', ctx.lod === 0 ? fair(mesh, { iterations: 2, keep: 'creases' }) : mesh);
  },
});
```

| Piece | What it does | Source |
|---|---|---|
| Shapes: `sphere`, `ellipsoid`, `superellipsoid`, `capsule`, `roundCone` (tapered limb, horn), `roundBox`, `cone`, `torus`, with `rotate` | the masses | `sculpt-edit.ts` |
| `op: 'add' \| 'subtract' \| 'intersect' \| 'paint'`, `blend` in metres | booleans with a soft seam; colour rides the same weights | `sculpt.ts` |
| `kernel: 'quad' \| 'cubic'` | cubic is C2: no highlight kink where a blend ends | `sdf-ops.ts` |
| `{ group: […] }` | folds its own edits first, so a subtract inside trims only that group | `sculpt-edit.ts` |
| `{ field, bounds }` | any field: `visualHull` from drawings, `sd.*`, `sd.displace(f, valueNoise(rng), amount)` | `sdf.ts` |
| `skin([{ at, r }, …], { blend })` | a tube along a chain with a radius per node: tails, horns, roots | `kinds/creature-skin.ts` |
| `detail: [{ bounds, factor: 2 \| 4 }]` | meshes a box finer (a face, a paw), stitched into one closed surface | `sdf-detail.ts` |
| `mirror: 'y'` | symmetry, with a per-edit opt-out | `sculpt.ts` |
| `fair(mesh, { iterations, keep: 'creases' })` | smooths the surface, pins the creases | `passes/fair.ts` |

`resolution` is the voxel edge in metres and the LOD knob. Normals come from the field gradient, so a coarse LOD2 still shades like the exact surface.

## Strokes
`{ stroke, path, radius: r | [start, end], depth }` displaces everything folded before it.

| Stroke | Makes |
|---|---|
| `crease` | a V-groove: eyelid fold, lip line, panel seam |
| `pinch` | a sharp ridge: brow edge, knuckle |
| `inflate` | a smooth swell |
| `clay` | a flat-topped layer `depth` thick |
| `flatten` | pulls towards the plane through the path with `normal`, by at most `depth` |

## Stamps: scales, warts, sockets, pores
One vector-displacement stamp placed many times, never noise:

```ts
import { hornBase, scalePatch, scatterStamps, sd, vdmEdit } from '@developerz.ai/ts23d';
import { createRng, type SculptEdit, type Vec3 } from '@developerz.ai/ts23d';

const field = sd.ellipsoid([0, 0, 1], [0.8, 0.4, 0.4]);
const bounds: readonly [Vec3, Vec3] = [[-0.9, -0.5, 0.5], [0.9, 0.5, 1.5]];
const places = scatterStamps({ field, bounds, rng: createRng(7), scale: 0.26, depth: 0.016, flow: () => [-1, 0, 0] });
export const surface: SculptEdit[] = [
  { vdm: scalePatch({ rows: 1, cols: 1, seed: 11 }), places },
  vdmEdit(hornBase({ rings: 3 }), { at: [0.7, 0, 1.2], normal: [0.5, 0, 1], scale: 0.33, depth: 0.018 }),
];
```

- Library: `scalePatch`, `wart`, `hornBase`, `toothSocket`, `poreField`, `scarWelt`, `furrow`. `bun run vdm:import` turns a CC0 brush PNG into a committed stamp.
- `scatterStamps` spaces them by Poisson disk on the surface; `flow` aims them, `zone` and `size` mask and grade them.
- LOD: full at LOD0, the big ones shallower at LOD1, none at LOD2 (colour carries them).
- No true overhangs, and no colour of their own: paint with a `paint` edit.

## Working order
Primary masses (skull, ribcage, block) → secondary forms (features, folds) → tertiary surface (pores, scales), each at LOD0 only when it is smaller than the LOD1 cell.
Check the outline in all six views before the next stage.

## A hole or a missing patch
The grid skips blocks it can prove empty from the field's declared slope bound. A field of your own that rises faster than it declares gets culled wrongly:
`probeLipschitz` samples it and catches the lie. Every built-in edit declares its cost.

## Not built
Bend, twist and taper of a group; posing a group about a pivot; a cage deformer; a `revolve` shape inside a sculpt; form tags that drop tertiary edits by LOD;
full octree refinement. `lattice` is the truss primitive, not a deformer.

Sources for the method: [Blender manual: Remesh](https://docs.blender.org/manual/en/latest/modeling/modifiers/generate/remesh.html),
[ZBrush base meshes](https://help.maxon.net/zbr/en-us/Content/html/features/main-features/base-mesh-creation/base-mesh-creation.html),
A. Evans, [Learning from failure](https://advances.realtimerendering.com/s2015/AlexEvans_SIGGRAPH-2015-sml.pdf) (SDF sculpting in Dreams, SIGGRAPH 2015),
I. Quílez' distance functions.
