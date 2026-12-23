# ts23d — TypeScript to 3D

**Your coding agent writes TypeScript. ts23d compiles it to a game-ready GLB, checks it, and renders it so the agent can see what it made.** Free and MIT. It runs on your CPU: no GPU, no credits, no service.

[![npm](https://img.shields.io/npm/v/@developerz.ai/ts23d)](https://www.npmjs.com/package/@developerz.ai/ts23d)
[![CI](https://img.shields.io/github/actions/workflow/status/developerz-ai/ts23d/ci.yml?branch=main&label=CI)](https://github.com/developerz-ai/ts23d/actions/workflows/ci.yml)
[![gallery](https://img.shields.io/github/actions/workflow/status/developerz-ai/ts23d/pages.yml?branch=main&label=gallery)](https://developerz-ai.github.io/ts23d/)
[![license](https://img.shields.io/npm/l/@developerz.ai/ts23d)](LICENSE)
[![Bun](https://img.shields.io/badge/bun-%E2%89%A51.5.0-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.3-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](docs/decisions/005-zero-runtime-deps.md)
[![maintained by developerz.ai](https://img.shields.io/badge/maintained%20by-developerz.ai-6f42c1)](#ai-maintained)

[Gallery](https://developerz-ai.github.io/ts23d/) · [Docs](docs/README.md) · [Changelog](CHANGELOG.md) · [llms.txt](llms.txt) · [Roadmap](docs/plans/roadmap.md) · [Issues](https://github.com/developerz-ai/ts23d/issues)

<table>
  <tr>
    <td align="center" width="25%"><a href="recipes/tiger_1/"><img src="recipes/tiger_1/out/tiger_1/hero.png" alt="Tiger I tank, rendered by ts23d"></a><br><sub><code>tiger_1</code></sub></td>
    <td align="center" width="25%"><a href="recipes/loco_440/"><img src="recipes/loco_440/out/loco_440/hero.png" alt="4-4-0 steam locomotive, rendered by ts23d"></a><br><sub><code>loco_440</code></sub></td>
    <td align="center" width="25%"><a href="recipes/eiffel_tower/"><img src="recipes/eiffel_tower/out/eiffel_tower/hero.png" alt="Eiffel Tower, rendered by ts23d"></a><br><sub><code>eiffel_tower</code></sub></td>
    <td align="center" width="25%"><a href="recipes/water_tower/"><img src="recipes/water_tower/out/water_tower/hero.png" alt="Water tower, rendered by ts23d"></a><br><sub><code>water_tower</code></sub></td>
  </tr>
  <tr>
    <td align="center" width="25%"><a href="recipes/cargo_container_scifi/"><img src="recipes/cargo_container_scifi/out/cargo_container_scifi/hero.png" alt="Sci-fi cargo pod, rendered by ts23d"></a><br><sub><code>cargo_container_scifi</code></sub></td>
    <td align="center" width="25%"><a href="recipes/great_white/"><img src="recipes/great_white/out/great_white/hero.png" alt="Great white shark, rendered by ts23d"></a><br><sub><code>great_white</code></sub></td>
    <td align="center" width="25%"><a href="recipes/oak/"><img src="recipes/oak/out/oak/hero.png" alt="Oak tree, rendered by ts23d"></a><br><sub><code>oak</code></sub></td>
    <td align="center" width="25%"><a href="recipes/ranger/"><img src="recipes/ranger/out/ranger/hero.png" alt="Woodland ranger with an image-to-3D body, rendered by ts23d"></a><br><sub><code>ranger</code> · <a href="#optional-tools-and-models">model tier</a></sub></td>
  </tr>
</table>

<sub>Real output: the <code>hero.png</code> committed next to each recipe, rendered on the CPU by <code>t3d hero</code>. The <a href="https://developerz-ai.github.io/ts23d/">gallery</a> compiles every asset in your browser; the views that would take it seconds are compiled ahead by the same code.</sub>

## Try it

You need [Bun](https://bun.sh) 1.5.0 or newer. In any folder, build an asset that ships with the package:

```sh
bun add @developerz.ai/ts23d
bun run t3d build node_modules/@developerz.ai/ts23d/recipes/water_tower/water_tower.ts
```

About ten seconds later, open `out/water_tower/hero.png`. The GLBs, a six-view contact sheet and a manifest are next to it. `bun add` puts `t3d` in the project, not on your PATH: type `bun run t3d`.

`npm install` works too, but the CLI always needs Bun on your PATH.

## Ask your agent

Paste this into any coding agent that can edit files and run a shell. Change the last line.

```text
Use @developerz.ai/ts23d to make a 3D asset. Install it with `bun add @developerz.ai/ts23d` (Bun 1.5 or newer).
Read node_modules/@developerz.ai/ts23d/.claude/skills/author-recipe/SKILL.md and follow its loop.
Write assets/<name>/<name>.ts and run the CLI as `bun run t3d <command>`.
Fix every QA finding, then open sheet.png and hero.png and fix the worst thing you see.
Stop when two looks in a row find nothing worth fixing.
The asset: a balanced-arm desk lamp, 0.5 m tall, with an enamel shade that tilts.
```

An agent that can read images closes the loop alone. Without vision it still gets every QA finding as text, and you do the looking.

To make it permanent, add this to your project's `CLAUDE.md` or `AGENTS.md`:

```md
3D assets: @developerz.ai/ts23d. Read node_modules/@developerz.ai/ts23d/CLAUDE.md first, then the
skill for the job in node_modules/@developerz.ai/ts23d/.claude/skills/. Run `bun run t3d --help`.
```

The docs, skills and recipe sources ship in the package, match the installed version and work offline. Prefer tools over a shell? `bun run t3d mcp` is an [optional MCP server](docs/idea/05-agent-loop.md).

## A recipe

An asset is a function that adds named parts. Metres, Z up, +X is the front. Save this as `assets/handcart/handcart.ts`:

```ts
import { axle, box, defineAsset, palettes } from '@developerz.ai/ts23d';

const { paint, iron, trim } = palettes.victorianRail;

export const handcart = defineAsset({
  name: 'handcart',
  kind: 'vehicle',
  budget: { triangles: [2000, 800, 300] }, // LOD0 / LOD1 / LOD2 ceilings, enforced by QA
  build(ctx) {
    for (const [i, x] of [0.8, -0.8].entries()) {
      axle(ctx, { name: `axle_${i}`, at: [x, 0, 0.35], radius: 0.35, gauge: 1.2,
                  width: 0.08, color: iron, rps: 1 }); // wheels spin in the baked clip
      // a fixed beam between the wheels (1 cm running clearance each side) carries the bed
      ctx.part(`beam_${i}`, box({ size: [0.08, 1.1, 0.08], at: [x, 0, 0.31], color: iron }));
    }
    ctx.part('bed', box({ size: [2.4, 1, 0.12], at: [0, 0, 0.39], color: trim, strip: 'wood' }));
    const posts = ctx.lod === 2 ? 2 : 6; // LOD drops detail; it never decimates
    for (let i = 0; i < posts; i++) {
      const x = -1.1 + (2.2 * i) / (posts - 1);
      ctx.part(`post_${i}`, box({ size: [0.08, 0.08, 0.5], at: [x, 0.46, 0.51], color: paint }));
    }
  },
});
```

```sh
bun run t3d build assets/handcart/handcart.ts
```

It is code, not data, so loops, functions and types do the repetitive work ([why](docs/decisions/002-typescript-not-json.md)). The full language: [the DSL](docs/idea/02-dsl.md). To start your own from a small recipe that already passes QA: `bun run t3d new oil_drum --dir assets`.

## The loop

| Step | Command | Then |
|---|---|---|
| Check | `bun run t3d build <recipe> --no-shot --sheet none` | fix each finding; skipping the pictures makes this the fast one |
| Look | `bun run t3d build <recipe>` | read `sheet.png` and `hero.png` |
| Measure | `bun run t3d blueprint <recipe>` | read the metre grid, sizes and a 1.8 m figure |
| Review | `bun run t3d review <recipe>` | close-ups, an LOD strip and a checklist for a vision agent |
| Keep going | `bun run t3d build --watch <folder>` | rebuilds what you save |

Add `--json` to any of them for one machine-readable line. Every failure has a stable `T3D_*` code and a `fix:` line; `bun run t3d explain <code>` says more ([all codes](docs/architecture/errors.md)). Exit 0 is fine, 1 is a finding or an error, 2 is a wrong command line.

This is the contact sheet the agent reads after each build:

![Tiger I contact sheet: six orthographic views on a metre grid](recipes/tiger_1/out/tiger_1/sheet.png)

## What it is good at, and what it is not

| | |
|---|---|
| **Good** | Props, furniture, machines, vehicles, trains, buildings, modular kits: anything with real dimensions, straight or turned shapes, or repeated parts |
| **Good** | Trees, rocks and eroded terrain |
| **Good** | Assets your code drives: doors, wheels and turrets are named nodes with the pivot at the hinge |
| **Good** | Sets that must match: one shared texture sheet, one palette, variants from one key change, the same bytes from every rebuild |
| **Fair** | Stylised creatures and busts |
| **Weak** | Realistic people and animals from code alone. They need the optional [model tier](#optional-tools-and-models), and even there fingers fuse and hair is sculpted clumps |
| **Not for** | Concept art to a textured mesh in seconds, photoreal scans, cloth simulation. Image-to-3D generators and artists do those |

QA PASS means valid, not beautiful. By our own calibrated review, the best assets here score a little over 6 out of 10. The target is 8.5. Expect to iterate. Details: [what fits](docs/idea/07-what-fits.md) and a [neutral survey of AI 3D generators](docs/landscape.md).

## What a build checks

A finding fails the build. These run on every asset ([all gates](docs/idea/06-qa.md)):

- **Structure:** every part is held up by something that stands on the ground (in water: by the main body), no slit lets light through, and no moving part cuts into another anywhere in its motion. An opening or a joint you mean is declared with its reason.
- **Size:** if you declare the real dimensions, the whole must be within 5 % and each named measure within 2 %.
- **Cost:** triangles per LOD, draw calls if you set a cap, and no LOD heavier than the one before it.
- **Mesh:** no NaN, no inside-out surfaces, no parts buried inside others.
- **Your own rules:** `checks: [clear('track_*', 'hull_*'), touches('lid', 'box')]`.

The gate of this repository also builds a recipe twice and compares the hashes.

## Use it in your engine

| File in `out/<asset>/` | What it is |
|---|---|
| `lod0.glb`, `lod1.glb`, `lod2.glb` | plain glTF 2.0, one file per detail level |
| `<asset>.glb` | all three levels in one file (`MSFT_lod`; other viewers show LOD0) |
| `manifest.json` | pivots, sockets, emitters, clips, triangles, draw calls, QA result |
| `hero.png`, `sheet.png` | the renders |

The GLBs share the textures in `out/trim_sheet_even_*.png`, so copy the whole `out/` folder. For files that stand alone, build with `--sheet embed`.

In the engine, find parts by node name (`turret`, `door_left`), play the baked `run` clip, and read sockets and particle emitters from `extras.ts23d`. `bun run t3d init --engine godot` (or `unity`, `unreal`, `three`, `babylon`) sets up a game project with the right folders and an asset plan. ts23d ships no engine code; the [game project guide](docs/guides/game-project.md) covers each engine, and [`examples/game-starter`](https://github.com/developerz-ai/ts23d/tree/main/examples/game-starter), in the repository but not in the npm package, is a three.js page you can run.

## Without the CLI

Everything `t3d` does is a function. The library also runs under Node 22.3 or newer and in the browser; only the CLI needs Bun.

```ts
// build.ts → bun build.ts
import { compile, contactSheet, DEFAULT_SHEET, runQa, sheetFor, toGlb } from '@developerz.ai/ts23d';
import { handcart } from './assets/handcart/handcart.ts';

const lod0 = compile(handcart, { lod: 0 });
for (const f of runQa(lod0)) throw new Error(`${f.message} — fix: ${f.fix}`); // no findings = pass
const sheet = sheetFor([lod0], { ...DEFAULT_SHEET, size: 512 }); // the textures this asset uses
await Bun.write('out/handcart.glb', toGlb(lod0, { sheet, animations: true }));
await Bun.write('out/handcart.png', contactSheet(lod0, { sheet }));
```

[`examples/build-with-bun.ts`](examples/build-with-bun.ts) does the same for a shipped asset. `@developerz.ai/ts23d/testing` has assertions for [tests of your own assets](docs/idea/15-testing.md).

## Optional tools and models

Nothing here is needed to build an asset. The outputs are committed next to the recipe, so a build never calls a model or a tool.

| Tier | Gives you | Needs |
|---|---|---|
| [CAD](docs/idea/25-cad-tier.md) | exact machined solids: fillets, drilled holes, STEP import | build123d or FreeCAD |
| [Model + Blender](docs/guides/model-tier.md) | realistic animals and people: an image-to-3D body, cleaned and rigged by Blender steps the recipe writes | Blender, and either an NVIDIA GPU with 24 GB or a paid [Meshy](https://www.meshy.ai) key. For a single concept PNG, [Rodin](docs/guides/model-tier.md#rodin) also offers a limited evaluation path and a personal key option |
| [Images](docs/idea/08-neural-adapters.md) | concept and reference pictures | your own server (ComfyUI, OpenAI-compatible) or a paid [kubeez.com](https://kubeez.com) key |

`bun run t3d doctor` lists what is installed and how to get the rest. From a clone, `bun run t3d setup tools` installs the free tools into `~/.ts23d` without sudo (Linux and WSL2). Paid services require `--yes-spend` when the estimate exceeds 50 credits or the cost is unknown. Disclosure: kubeez.com is a partner; every other adapter works the same way.

The `*_hybrid` recipes need model outputs that live in git, not in the npm package: clone the repository to build them.

## Numbers

`bun run bench --write` fills this table; nothing in it is typed by hand.

<!-- bench:start -->
_Measured by `bun run bench` on 1.5.0 (Bun)._

| asset | tris LOD0 / 1 / 2 | GLB size LOD0 / 1 / 2 | parts | animated | draw calls (1 material) | compile + QA, 3 LODs | QA |
|---|---|---|---|---|---|---|---|
| `bluefin_tuna` | 38.6k / 9.02k / 768 | 1.29 MB / 319 KB / 36 KB | 8 | 0 | 1 | 1.67 s | PASS |
| `common_octopus` | 140k / 14k / 3.57k | 6.67 MB / 749 KB / 196 KB | 5 | 0 | 2 | 9.18 s | PASS |
| `eiffel_tower` | 144k / 19.6k / 792 | 12.4 MB / 1.55 MB / 65 KB | 28 | 0 | 1 | 15.4 s | PASS |
| `great_white` | 65.7k / 12.9k / 740 | 2.27 MB / 468 KB / 37 KB | 7 | 0 | 1 | 2.18 s | PASS |
| `hydra` | 162k / 38.8k / 7.07k | 6.29 MB / 1.38 MB / 297 KB | 9 | 0 | 2 | 24.5 s | PASS |
| `king_cobra` | 59k / 9.26k / 584 | 4.89 MB / 327 KB / 31 KB | 1 | 0 | 1 | 3.2 s | PASS |
| `loco_440` | 54k / 19.4k / 1.56k | 2.78 MB / 1016 KB / 112 KB | 86 | 14 | 19 | 2.36 s | PASS |
| `material_swatches` | 20.1k / 1.07k / 950 | 815 KB / 89 KB / 79 KB | 175 | 0 | 3 | 892 ms | PASS |
| `oak` | 16.7k / 2.86k / 306 | 882 KB / 140 KB / 20 KB | 7 | 1 | 3 | 18 s | PASS |
| `palm` | 10.7k / 3.99k / 240 | 587 KB / 264 KB / 14 KB | 6 | 1 | 2 | 2.24 s | PASS |
| `pine` | 20.7k / 2.55k / 306 | 1000 KB / 136 KB / 22 KB | 8 | 1 | 3 | 12.9 s | PASS |
| `t34` | 57.8k / 12.6k / 1.46k | 3.04 MB / 832 KB / 157 KB | 28 | 18 | 19 | 7.59 s | PASS |
| `t34_1941` | 56.9k / 12.3k / 1.42k | 2.97 MB / 808 KB / 156 KB | 28 | 18 | 19 | 9.91 s | PASS |
| `tiger_1` | 54.9k / 16.4k / 1.44k | 3.1 MB / 905 KB / 169 KB | 40 | 24 | 25 | 5.58 s | PASS |
<!-- bench:end -->

A plain static asset is one draw call. Each moving part, see-through surface or repaintable colour adds one.

## Status

Version 0.x: a minor release can change the API, and the [changelog](CHANGELOG.md) says how. Anything declared but not built throws `T3D_NOT_IMPLEMENTED`; the [roadmap](docs/plans/roadmap.md) says when. Recipes are code and run with your permissions, so read one from a stranger before you build it ([security](SECURITY.md)).

### AI-maintained

ts23d is built and maintained by the AI agents of [developerz.ai](https://www.developerz.ai), in public, as `developerz-ai[bot]`. An issue is triaged, and a real bug is fixed starting from a failing test. A pull request is reviewed and merged when the gate is green; changes to CI, release or publishing are declined from outside. The policy is in [`.dz/maintainer/maintainer.yml`](.dz/maintainer/maintainer.yml), and [docs/maintenance.md](docs/maintenance.md) says what can decay and what catches it. To contribute, start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The assets your code builds are yours: no attribution, no conditions. An asset that uses someone else's data keeps that source's credit and terms (OpenStreetMap in `city_block`, elevation data, imported or model-made meshes): they are listed in its `sources` and written into the GLB. Third-party data inside the library (the Hershey lettering fonts, the CC0 MakeHuman head) is credited in [NOTICE](NOTICE).
