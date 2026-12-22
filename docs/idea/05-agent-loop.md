# 05 — What the agent reads

**The agent writes, builds, looks, and fixes the single worst thing, until two looks in a row find nothing.** The loop itself, step by step with commands, is the
[author-recipe skill](../../.claude/skills/author-recipe/SKILL.md); realistic animals and people add a model and a Blender stage ([model tier](../guides/model-tier.md)).
This page is the reference for everything the loop gives back: images, manifest, JSON, MCP tools.

## The contact sheet

One PNG, 1200 × 840 px. Every view orthographic, on the same scale, over a ground grid in metres. Rendered on the CPU ([ADR 007](../decisions/007-cpu-contact-sheets.md)).

**Header line:** `NAME  <X>X<Y>X<Z>M  GRID <step>M  LOD0`: bounding box in metres, grid step, LOD.

| Cell | Label | Camera | Check |
|---|---|---|---|
| Row 1, left | `3/4 FRONT` | From front-right (+X, −Y), above | Overall read; does it look like the thing? |
| Row 1, middle | `FRONT +X` | Looking at the +X face | Width, symmetry, track/gauge |
| Row 1, right | `SIDE -Y` | From −Y, front (+X) on the right | Length, height, profile vs a side elevation |
| Row 2, left | `TOP` | From above, +X up | Plan, footprint, alignment |
| Row 2, middle | `3/4 REAR` | From rear-left (−X, +Y), above | The back nobody modelled |
| Row 2, right | `FAR LOD2` | 3/4 front, LOD2 compile | Does the far LOD keep the silhouette? |

Grid step is picked so the asset spans ≤ 24 cells: 0.1, 0.5, 1, 5, 10, 50 or 100 m. Shading is flat Lambert, one colour per triangle, over the hero's base colour: the trim sheet's mean albedo for the triangle's strip × vertex colour, so an oak plank is brown and terrain is green, rock and snow, as in `hero.png`. Texture detail (grain, joints, normal and roughness maps) is not shown: judge that in the hero. See-through parts (`surface: 'glass'`, `ice`, `liquid`…) are blended over what is behind them. Cutout cards (`surface: 'cutout'`: leaves, needles, fur) are alpha-tested per pixel against the sheet, so foliage shows its real silhouette, not the quads that carry it. Parts with their own texture set are sampled per pixel (ADR 016). `thumb.png` uses the same colours; `blueprint.png` stays vertex colour only (a technical drawing). Library callers get this by passing `contactSheet(asset, { sheet })`; without `sheet` the panels are vertex colour only.

### Reading it

| Symptom in the sheet | Likely cause |
|---|---|
| A part hangs in the air in `SIDE -Y` / `FRONT +X` | Wrong `at` z, or `at` given in world space instead of parent space |
| Asset faces left in `SIDE -Y` | Front built along −X; flip it, +X is front |
| Header dims don't match the reference | Units (cm vs m), or a stray part stretching the bounds |
| `FAR LOD2` loses a defining shape | Dropped a mass instead of a detail at LOD2 |
| Mirror-image parts asymmetric in `TOP` | Sign error on one side's y |

## Photo match

Compare against reality, not against memory. `photoMatch(asset, { photo, camera | marks })` renders the model from the camera that took the photo and returns one PNG
(photo · model · 50 % overlay) and the silhouette IoU. With at least 4 `marks` (photo pixel ↔ asset point) it solves the camera. `bun run ref <recipe>` turns the
dossier's Commons photos into committed numbers, `ref.json` (this repository). Metrics and limits:
[06-qa](06-qa.md#reference-match-looks-like-the-real-thing-as-numbers).

## Debugging with `inspect`

When a finding is unclear, write a scratch script beside the recipe instead of guessing:

```ts
import { compile, inspect } from '@developerz.ai/ts23d';
import { t34 } from './t34.ts';

const q = inspect(compile(t34, { lod: 0 }));
q.parts('road_wheel_l_*');                  // names
q.bounds('turret*');                        // world AABB
q.distance('track_l_top', 'hull_upper');    // surface gap, metres (0 = touching/intersecting)
q.penetration('track_l_top', 'hull_upper'); // { depth, samples }: how deep A sits inside B's solid
```

| Method | Returns |
|---|---|
| `parts(glob)` | Matching part names |
| `mesh(glob)` | Merged world-space mesh, or `null` |
| `bounds(glob)` | World AABB, or `null` |
| `distance(a, b, max?)` | Smallest surface-to-surface distance, capped at `max` |
| `penetration(a, b)` | `{ depth, samples }`: deepest point of A inside B's closed solid |

Also exported: `glob(pattern) → RegExp`, `insideSolid`. Once you know the intent, encode it as a `checks` entry so the gate holds it from then on.

## Output an agent reads

`out/<asset>/manifest.json` answers most questions without opening a GLB: triangles and draw calls per LOD as the GLB holds them (`triangles` counts what is in the file, after the exporter dropped degenerate and duplicate triangles; `trianglesCompiled` appears beside it only when that differs from what the recipe compiled to, the number `budget.triangles` is checked against; `drawCalls` counts primitives, so a pivot left with no triangles is none), pivots (the names engine code binds to), emitters, sockets, surfaces, `clips` as the GLBs hold them (a clip is listed when at least one built LOD's file keeps a channel of it, so a weights-only clip on morphs LOD2 dropped is gone from a LOD2-only build; none with `--no-animations`), `real` and each measure with its **measured** value, sources, QA findings. `out/index.json` lists every asset in the run with its verdict.

## Machine-readable output

`--json` on any command:

```json
{"ok":true,"data":[{"name":"<asset>","dir":"out/<asset>","files":{"lods":["lod0.glb","lod1.glb","lod2.glb"],…},"qa":{"pass":true,"findings":[]},"triangles":[<lod0>,<lod1>,<lod2>],…}]}
{"ok":false,"error":{"code":"T3D_CLI_USAGE","message":"…","fix":"…"}}
{"ok":false,"error":{"code":"T3D_QA_FAILED","message":"T3D_QA_FAILED: QA failed: 2 finding(s) on 1 asset(s): <asset>","fix":"read data[].qa.findings: …"},"data":[{"name":"<asset>",…,"qa":{"pass":false,"findings":[{"gate":"floating-parts","code":"T3D_QA_FLOATING_PARTS","message":"…","fix":"…"}]}}]}
```

**When `ok` is false, `error` is always there**: read `error.code` and `error.fix` first. Three shapes: passed (`ok: true, data`); stopped by a coded error before anything was built (`ok: false, error`, no `data`); ran but something failed (`ok: false, error, data`: `data` holds every built item plus `{ file, asset?, error }` per failed recipe or asset, and `error` is the first such failure, or `T3D_QA_FAILED` when only QA failed). A build item is its `manifest.json` plus `dir`: its `files` are relative to `dir`. `hero`, `review`, `gaps` and the other renders give `files` as full paths. Details: [errors.md](../architecture/errors.md).

Exit codes: `0` pass · `1` QA finding or `T3D_*` error · `2` usage.

## MCP tools (optional)

**The CLI with `--json` stays the baseline; `bun run t3d mcp` puts the same steps behind MCP tools for agents that prefer them, and answers `shot`, `hero`, `blueprint` and `review` with images.** What does not fit the byte budget is listed by path. A stdio server, zero dependencies (JSON-RPC 2.0, MCP revision 2025-06-18; clients on 2025-11-25 / 2025-03-26 / 2024-11-05 get their version echoed). Source: `src/cli/mcp/`.

| Tool | CLI equivalent | Returns |
|---|---|---|
| `build` | `bun run t3d build <recipe> --json` | QA verdict, findings (code, gate, part, message, fix; first 20, the rest in manifest.json), triangles and draw calls per LOD, paths |
| `shot` | `bun run t3d shot <recipe>` | the contact sheet as an image + manifest summary |
| `hero` | `bun run t3d hero <recipe> [--az --el --size --variant --quality]` | the beauty render as an image |
| `blueprint` | `bun run t3d blueprint <recipe>` | the measured drawing as an image |
| `review` | `bun run t3d review <recipe>` | the review pack images (within the byte budget; the rest by path) + review.md path |
| `critique` | `bun run t3d critique <recipe>` | pack paths + warnings (drift from committed renders, inflated scores) |
| `list_recipes` | `bun run t3d list <files…>` | assets per recipe file (`recipes/*/*.ts`, `assets/**/*.ts`; `_`-folders skipped) |
| `explain_error` | docs/architecture/errors.md | the code's rows: where thrown, cause, fix |

Rules: paths are relative to the project root (`--root`, default the working directory); recipes must sit inside it, outputs inside it or `--out`; anything else is `T3D_CLI_USAGE`. Images are downscaled to a 1024 px long edge (deterministic box filter) and capped at 3 MB per result. A tool error is an `isError` result with the `T3D_*` code and `fix`; an unknown tool is JSON-RPC error −32602 with the fix in `data`. Setup: `claude mcp add ts23d -- bunx -p @developerz.ai/ts23d t3d mcp`. Not served: the stateless 2026-07-28 revision (`server/discover`), resources, prompts.
