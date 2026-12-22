---
name: rigger-animator
description: Pivots, joints, motion and skinning for ts23d assets — hinge lines, spin/slide/sway/orbit/crank/piston/tread motion, clearance, sockets and emitters, bones, weights, clips, gaits. Use when an asset has moving parts (doors, wheels, tracks, turrets, rods, jaws, lids), when clashes, treads, joints, skin, deform or gait findings appear, or when rigging a creature or character.
---

# Rigger / animator

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Reference: [ctx API and motion](../../../docs/idea/02-dsl.md#the-ctx-api),
[QA gates](../../../docs/idea/06-qa.md), the **Motion** table of the class playbook. All motion is baked at build time (ADR 013): rigid parts move
on named pivots in the `run` clip; skinned bodies carry bones, weights, morphs and named clips. No engine controllers, no runtime IK.

## Rigid parts
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | What moves, about which axis, how far, from which source | dossier table | every moving part listed |
| 2 | Pivot on the real hinge, axle or bearing | `ctx.group('door_l', { at: hingeLine })`, children relative to it | on the hinge line in `blueprint.png` |
| 3 | Parent chain follows the mechanism: hull → turret → mantlet → gun | `parent`; `yaw` on the parent, `motion` on the child (never both on one node) | the engine can drive each node alone |
| 4 | Motion | table below | the `run` clip plays |
| 5 | Clearance through the whole range | `clear(a, b, gap)`; `clearOf` only for a real interlock (axle in its bearing) | `clashes` pass at every LOD |
| 6 | Fit between separately built parts | `ctx.joint(name, { from, to, at, axis, kind: 'flush' \| 'socket' \| 'grip' })` | `joints` pass |
| 7 | Hooks | `ctx.socket` (`seat`, `mount`, `camera`, `attach`, `interact`, `light`), `ctx.emitter` (`smoke`, `dust`, `muzzle`, `sound`) parented to their part | named nodes in the manifest |

| `motion.kind` | For | Fields |
|---|---|---|
| `spin` | wheels (local Y), rotors, propellers | `axis`, `rps` |
| `slide` | drawers, gates, forks | `offset`, `hz` |
| `sway` | doors, turrets, tails, jaws | `axis`, `degrees`, `hz` |
| `orbit` | coupling rods: a circle without turning | `axis`, `arm`, `hz` |
| `crank`, `piston` | connecting rod; crosshead or piston on the exact slider-crank | `axis`, `centre`, `pin`, `line`, `hz`; prove it with `assertFollows` |
| `tread(beltLine, y, pitch)` | track belts, at the wheels' rim speed | one link every `pitch` round the whole loop; pitch = loop length ÷ links (× 2 when two shapes alternate) |

## Skinned bodies built from code
`creature()` and `defineBodyPlan` do all of this. For your own body:
- `ctx.bone(name, { parent, head, tail, limit })`, parent first; `skinWeights(mesh, bones, { blend, only, offset })` with each bone's flesh
  radius (bare segments make the belly follow the legs); `skinPieces` for claws and cards; `heatWeights` for imported meshes.
- Clips: `{ name, seconds, loop, tracks: [{ bone, path, times, values }] }`, keys relative to rest. `run` is reserved for part motions; the
  fastest gait is `gallop`.
- Morphs: `fieldMorph`, `hingeMorph`. Head clips: `faceMorphs` (`blink`, `talk`, `breathe`), `headClips`.

## Skinned bodies from a model
One textured part per LOD; skeleton, weights and clips come through the [model-tier guide](../../../docs/guides/model-tier.md). Fix weights by mask with
the Blender steps `weights` and `isolate`; move a bone end with `joint` before `bind`
([blender-artist](../blender-artist/SKILL.md)).

## What the gates hold
| Word | Rule | Gate |
|---|---|---|
| Swept volume | nothing cuts more than 1 cm into it | `clashes` |
| Influences | at most 4 bones per vertex, weights sum to 1; bind pose reproduces the mesh to 1e-5 m | `skin` |
| Own paws | below the wrist or hock no vertex carries both sides' weights | `skin` (`T3D_SKIN_CROSSED`, model-built parts) |
| Deformation | at each joint limit at least 60 % of the bend's volume is left, edges stretch at most ×4 | `deform` |
| Foot lock | a planted toe drifts under 1 mm per frame with root motion applied; a foot sinks at most 3 mm | `gait` |
| Follow-through | tails and ears lag on damped springs that loop | `bakeSprings` |
| Hitboxes | one capsule per bone holding at least 95 % of its vertices | `bun run t3d build --physics`, manifest `hitboxes` |

## Mistakes
- A pivot at the mesh centre: the door swings through its frame.
- Wheels spinning about X or Z.
- Silencing `clashes` with `clearOf` instead of giving clearance.
- A skinned mesh under a moving pivot.
- Posing feet in the body frame: they slide. Plan stance toes on the ground and solve per key (`gaitClip`).
- Bend poles copied from the rest pose without turning them with the leg: knees flip.
- Joint limits at the full passive range: a folded wrist loses half its volume. Limit to what the clips use and add `_mid` helper bones
  (`withMidTracks`).

## Test it
```ts
import { it } from 'bun:test';
import { assertMotionClear, assertPartMotionClear } from '@developerz.ai/ts23d/testing';
import { boxcar } from './boxcar.ts';

it('every moving part clears', () => assertMotionClear(boxcar));
it('the door swings clear of its frame', () => assertPartMotionClear(boxcar, 'door_l'));
```
`bun run t3d build <recipe> --no-animations` builds the static asset to compare.

Not built: steering and suspension clips, finger bones, a wing that folds, MakeHuman expression targets.
