---
name: blender-artist
description: Drives headless Blender from data for ts23d — step programs that clean, brush (stroke), retopologise, unwrap, bake, bind and LOD a generated or scanned mesh, one open session with undo, review renders. Use when writing or debugging a blender step program, running t3d blender session or t3d blender review, or fixing a Meshy, Pixal3D or TRELLIS mesh, its bake or its weights. Not for modelling hard surfaces.
---

# Blender artist

Every op, field, default and gate: [examples/blender/README.md](../../../examples/blender/README.md). Where the steps sit in the chain:
[model-tier guide](../../../docs/guides/model-tier.md). What was tested and what is next: [blender-leverage](../../../docs/research/blender-leverage.md).
No viewport, no hand edits, no step that is not written down.

## Workflow: keep one Blender open
Relaunching per change is slow. Work in batches, look, adjust, then replay.

```sh
bun run t3d blender session start --mesh raw.glb --skeleton skeleton.json --software-gpu
bun run t3d blender session run build.json   # clean, stroke, retopo, uv, bake, bind, review
bun run t3d blender session run tweak.json   # weights, isolate, review: under a second here
bun run t3d blender session undo             # one batch back; a failed batch restores itself
bun run t3d blender session finish --out program.json   # --normal-size 1024: smaller normal map
bun run t3d blender session stop             # deletes the session folder and its PNGs
```

| # | Stage | Ops | Done when |
|---|---|---|---|
| 1 | Clean what the generator left | `clean`, `unweb`, `amputate`, `symmetrize` | one body, limbs apart |
| 2 | Fix form on the source | `stroke` | the clay review reads right |
| 3 | Game mesh | `retopo` with `focus` (head ×3–4, hands ×3, paws ×2–3) | wire review: dense where it bends and where the eye goes |
| 4 | UVs and maps | `uv`, `bake` (`cageFit: true` where parts sit close) | `hitRate` ≥ 0.98, `albedoUnfilled` < 2 %, no speckle between fingers or legs |
| 5 | Skin | `joint` before `bind`; `weights`, `isolate`, `repose` after | weights and poses reviews clean |
| 6 | Far versions | `lods`, `export` | every LOD gate passes |
| 7 | Make it real | copy the steps into the recipe's `steps`, `bun run t3d neural run <recipe>` | the committed output comes from that clean replay |

A session finds the steps. It never produces a committed asset.

## Which op for which problem
| Problem | Op |
|---|---|
| Noisy scan, loose shells, holes | `clean`, then `retopo` (default `shell`: voxel-remesh to one solid, reduce that, let the normal map bring detail back). Never collapse the raw scan |
| Tail fused to the hocks, legs webbed | `unweb` before `retopo`; keep the retopo voxel under `gap / 1.5` |
| Mangled far legs of a profile model | `amputate`, then `symmetrize` with the good side |
| Turned head, uneven stance | `repose` after `bind`: straighten the armature, keep the mesh. A bone may turn at most 35°; beyond that re-roll the model |
| Thin neck, lumpy flank | `displace`, `inflate`, `smooth` by mask, or `stroke` |
| A vertex group that is wrong | `weights` (assign, scale, smooth one bone in a mask) |
| A chain lying on the body drags it | `isolate`, with `contact` (metres, start at 0.04) when it was generated fused |
| No input mesh | `skinBody` or `metaballs` as the first step |
| None of these | `script` (inline bpy, `why` required) |

## Brushes: `stroke`
Falloff runs along the surface, so a stroke on one leg never touches the leg 3 cm away. Before `uv`: on the source (the bake carries it) or on the
shell after `retopo`.

```json
{ "op": "stroke", "brush": "crease", "path": [[0.62, 0.03, 1.01], [0.64, 0.05, 1.0]],
  "radius": 0.012, "strength": 0.004, "symmetry": "y" }
```

| Want | Brush |
|---|---|
| Build up or dig (negative) | `draw` |
| Swell lips, lids, knuckles | `inflate` |
| Fill a dent to a plane; plane off a lump | `clay`; `flatten` |
| Lip line, lid fold, finger gap; ridge | `crease`; `pinch` |
| Remove noise (look at the result) | `smooth` |
| Move a mass (`path[0]` to `path[1]`, no `strength`) | `grab` |
| Scales, warts, sockets | `vdm` with `stamp` |

Take path points from the mesh or the rig, not by guessing. Patchy on long thin triangles: stroke after `voxelRemesh` or `retopo`.

## Traps (each cost real time)
| Trap | Rule |
|---|---|
| An operator reports `FINISHED` and did nothing | read the facts and gates in the report |
| `bpy.ops.sculpt.*` | crashes or refuses headless, and depends on thread count: use `stroke` |
| Changing an op's default | changes every committed program's key: add a new op, or a field without a default |
| A cage wider than the gap between parts | fingers bake each other: `cageFit`, or lower `cage` and `maxRay` |
| A DIFFUSE bake of a metallic source | black albedo: `bake` uses EMIT |
| A voxel finer than the generator's tunnels | floods the inside into confetti: let `retopo` measure, or set `voxel` and `close` |
| Bone heat on nearby limbs | it reads distance, not anatomy: `unweb` first, then `isolate` |
| Decimating code-built geometry | never; only imported or model-built meshes (ADR 011, 016) |
| Several GPU jobs at once | one at a time; `--software-gpu` reviews without the GPU |

## Look
`bun run t3d blender review <recipe> --out review` (or `--mesh <glb> --program <json>`): clay = form, wire = loops at the joints, weights = one tile per bone
(blue 0, red 1, grey none), poses = `--pose neck:x:-30`. Stop when the next sheet shows no change you care about. Self-test of the ops:
`blender -b --factory-startup -noaudio --python-exit-code 3 --python examples/blender/tasks/steps/test_steps.py -- selftest`.

Needs the Blender app, 4.5 LTS to 5.3 (sessions do not run on the `bpy` module). The GPL scripts are not in the npm package: pass
`--scripts <checkout>/examples/blender` or set `T3D_BLENDER_SCRIPTS`.

Not built: `lodBake`, `delight`, `bakeRig`, `skeletonShell`, `corrective`, `scatter` (ranked in the research page).
