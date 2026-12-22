# 01 — Vision

**A free 3D asset generator for coding agents. The agent writes TypeScript; ts23d compiles it, deterministically, to game-ready glTF for Unity,
Unreal, Godot, three.js, Babylon or anything that reads glTF.** Use the LLM you already pay for to write the assets your project needs, with
QA gates and renders so the agent checks its own work.

## Scope: ts23d ends at the GLB

| In scope | Out of scope |
|---|---|
| Recipes → GLB × 3 LODs, textures, `manifest.json`, renders | Engines, game frameworks, runtime code |
| Hooks an engine binds to: named pivots, sockets, emitters, clips, colliders | Driving those hooks: that is your engine code |
| Export profiles and naming per engine (`--profile`) | Engine plugins |
| An asset gallery ([site](https://developerz-ai.github.io/ts23d/)) | A playable demo or game |

Also not goals: a modelling GUI (the editor is your agent), a hosted service (everything runs on your machine), beating image-to-3D models
at organic forms (plug one in instead).

## What you bring, what you get

| You bring | ts23d gives you |
|---|---|
| A coding agent that writes TypeScript | A DSL it already knows |
| A description, reference photos, real dimensions | GLB × 3 LODs with named, pivoted parts and baked motion |
| A machine with Bun | No GPU, no credits, no account |
| Git | Assets as diffable source; same seed, same bytes |

Start: [README](../../README.md) · write one: [author-recipe skill](../../.claude/skills/author-recipe/SKILL.md) · whole game:
[game-project guide](../guides/game-project.md).

## The promise, both halves

| Half | How |
|---|---|
| **High definition up close:** rivets, rods, window sashes, real proportions | code places detail N times for free; `real` dimensions held by the `proportions` and `measures` gates; painted trim sheet |
| **Cheap to draw:** games pay per draw call, vertex fetch and byte | one shared material; static parts batched into their pivot, so draws = moving pivots with geometry, plus 1 if anything stands still, in one material (a glass, cutout or repaintable part adds one), capped by `budget.draws`; 3 LODs from one source; welded, cache-ordered buffers with u16 indices and colours |

## Two tiers

| Tier | Makes | Needs |
|---|---|---|
| CPU (the default) | vehicles, buildings, props, scenes, terrain, vegetation, stylised creatures and busts, all as code | Bun |
| Optional tools and models | realistic animals and people ([model tier](../guides/model-tier.md)), exact machined solids ([CAD](25-cad-tier.md)), imported scans ([21](21-import.md)), an AI texture layer ([22](22-ai-finish.md)) | Blender, build123d, a GPU or a hosted service; outputs are cached inputs, so builds stay deterministic and offline |

## Why a compiler instead of generated meshes

| Generated mesh | Recipe compiler |
|---|---|
| Credits per attempt | Free: an iteration is a rebuild |
| Same prompt, different mesh | Same source + seed, same bytes |
| One fused mesh | `turret`, `gun`, `axle_0`: pivoted and animatable |
| A texture, so a draw call, per asset | One shared trim sheet |
| Needs repair: holes, scale, pivots, topology | Real units, pivots where parts hinge |

Decisions behind it: [ADR 001](../decisions/001-recipe-compiler-over-ai-meshes.md) (compiler over AI meshes),
[ADR 002](../decisions/002-typescript-not-json.md) (TypeScript, not JSON), [ADR 005](../decisions/005-zero-runtime-deps.md) (zero runtime
dependencies).

## Principles

- **Code is the asset.** The GLB is a build artefact.
- **Deterministic.** No ambient entropy, no clock, no platform maths.
- **Errors are instructions.** Every failure carries a `T3D_*` code, a cause and a fix ([errors](../architecture/errors.md)).
- **The agent is the user.** Contact sheets, `--json` and fix lines exist for an agent reading them.
- **Art is measurable.** Every art principle has a definition, a DSL word and a check ([16](16-art-as-text.md)).
- **Honest about fit.** Strong on hard surface; living things need the optional tier to look real ([07](07-what-fits.md)).
