---
name: technical-artist
description: Budgets, LODs, draw calls, export profiles, engine import, colliders, texture sets and determinism for ts23d assets, and the tests that hold them. Use when setting or fixing a triangle, draw or texture budget, LOD switching, export flags, an engine import problem, a determinism or hash failure, a slow build, or when writing a test or gate for an asset class.
---

# Technical artist

The bridge between art and engine: beautiful and cheap, and a rule without a script is a suggestion. References:
[glb-production](../../../docs/architecture/glb-production.md) (export rules, per-engine import table),
[gltf-capabilities](../../../docs/architecture/gltf-capabilities.md), [06-qa](../../../docs/idea/06-qa.md),
[game-project guide](../../../docs/guides/game-project.md), the [`/verify`](../../commands/verify.md) gate.

## Workflow
| # | Stage | ts23d | Check |
|---|---|---|---|
| 1 | Budget per class and LOD, before modelling | `budget: { triangles: [l0, l1, l2], draws? }`; presets in `BUDGETS`; the class ceilings in the playbooks are gated | `triangle-budget`, `draw-calls`, `T3D_BUDGET_BAND` |
| 2 | What each LOD keeps | `ctx.lod`, `ctx.pick([a, b, c])` for segments, counts, bevels: LOD0 dense, LOD1 lean, LOD2 outline in a few hundred triangles | `assertLodSilhouette(asset, 0.85)`; popping warnings in `bun run t3d review` |
| 3 | Switch distances | `lodCoverage: [a, b, c]`, screen-height fractions, descending; else derived | `<asset>.glb` carries `MSFT_lod` + `MSFT_screencoverage` |
| 4 | Draw calls | one per moving pivot plus one static body; an extra one only per `paint` slot, `surface`, `finish`, `optics` or texture set | manifest `drawCalls` matches intent |
| 5 | Hierarchy | a `ctx.group` pivot for anything an engine moves, at the real hinge; `ctx.socket`, `ctx.emitter` | `part-names`, `clashes` |
| 6 | Physics | `physics: { body, shell, density }`, part `collider`, `real.mass`; `bun run t3d build --physics` | `mass` within ±15 % |
| 7 | Engine | `--profile unreal\|unity\|godot\|rt\|web` sets LOD packaging, sheet size, AO and collider names (`UCX_`, `-convcolonly`); an explicit flag wins | import in the engine |
| 8 | Determinism | `ctx.rng` / `ctx.rng.fork(name)`, `dmath`; no `Math.random`, `Date`, `Math.sin` family or `**` | `bun run determinism`, `assertDeterministic`; after a refactor of shared code `bun run fingerprint` names every asset whose bytes moved |
| 9 | Build cost | `bun run bench`; `definePart` caches meshes per (params, LOD) | seconds per recipe |
| 10 | Automate | a test beside the recipe, failure case first; a new rule becomes a step of `bun run verify` | the rule fails a broken asset |

## Texture sets on model-built parts (ADR 016)
The trim sheet is the default. Only an imported or model-built part may carry its own `TextureSet`.

| Topic | Rule |
|---|---|
| Declare | `budget.textureSets: { count, size }` (1024, 2048 or 4096); square power-of-two PNGs; the part is `opaque` or `cutout`, without `paint` or `finish` (`T3D_TEXTURE_INVALID`) |
| Typical | albedo 2048 (sRGB), normal 1024 (green up), ORM 1024 (occlusion, roughness, metal) |
| LODs | one material per set on all three; LOD1 and 2 share LOD0's maps, so a collapse across a UV seam can smear a few texels |
| Decimation | model-built parts: the Blender `lods` step (bbox 1 % / 2 %, no lost surface, no new tunnel, at most 8 % UV-degenerate faces); other imported meshes: `simplify` (ADR 011); never code-built geometry |
| Repository | committed `neural/` at most 12 MB per recipe; raw 70–100 MB meshes stay local with their sha256 committed; a fresh clone builds from the committed Blender output |
| Determinism | GPU and Blender runs differ, so the committed bytes are the input (ADR 014) |

## Mistakes
- Decimating LOD0 instead of authoring LODs.
- Raising a budget to pass instead of dropping detail nobody sees.
- A `paint` slot per tiny part: draw calls explode.
- Iterating object keys whose order the recipe did not create.
- Engine runtime code: ts23d stops at GLB, textures and manifest.

## Test it
```ts
import { it } from 'bun:test';
import {
  assertBudget,
  assertDeterministic,
  assertLodSilhouette,
  assertQaPass,
} from '@developerz.ai/ts23d/testing';
import { boxcar } from './boxcar.ts';

it('QA clean at every LOD', () => assertQaPass(boxcar));
it('stays in budget', () => assertBudget(boxcar));
it('gives the same bytes twice', () => assertDeterministic(boxcar));
it('LOD2 keeps the outline', () => {
  assertLodSilhouette(boxcar, 0.85);
});
```
Mesh checks: `assertClosed`, `assertManifold`, `assertOutward`, `assertNoSelfIntersection` ([15-testing](../../../docs/idea/15-testing.md)).

Not built: KTX2, quantised or meshopt export from `bun run t3d build` (the optional `meshopt` and `ktx2` tool adapters post-process a file,
[08](../../../docs/idea/08-neural-adapters.md)), per-LOD texture atlases.
