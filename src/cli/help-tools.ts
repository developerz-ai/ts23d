// Help of the commands around the recipes: starting a project, the optional AI tiers, the machine.

import type { CommandHelp } from './help-types.ts';

export const TOOL_HELP = {
  new: {
    group: 'project',
    summary: 'one recipe folder: a dossier and a recipe that passes QA at once',
    usage: '<name> [--dir <folder>] [--json]',
    detail:
      'Writes <folder>/<name>/README.md (the reference dossier to fill first) and <name>.ts (a sized, sourced, LOD-gated prop to reshape). An existing file is never overwritten.',
    own: [
      ['--dir <folder>', 'where recipes live (default: recipes/ or assets/, whichever is there)'],
    ],
    examples: [
      ['oil_drum', 'then t3d build recipes/oil_drum/oil_drum.ts'],
      ['oil_drum --dir assets', 'in a game project made with t3d init'],
    ],
  },
  init: {
    group: 'project',
    summary: 'make a game project ts23d-ready (godot, unity, unreal, three, babylon)',
    usage: '[--engine <e>] [flags]',
    detail:
      'Writes assets/ (PLAN.md, style.ts), t3d.config.ts, an .mcp.json entry and package.json scripts that build into the import folder. Existing files are never overwritten; JSON files only gain missing keys. Without --engine it reads the project.',
    own: [
      ['--engine <e>', 'godot | unity | unreal | three | babylon'],
      ['--out <dir>', "import folder inside the project (default: the engine's)"],
      ['--brief "…"', 'one line about the game, into PLAN.md'],
      ['--dir <project>', 'the project folder (default: here)'],
    ],
    examples: [
      ['--engine godot --brief "a wolf hunts deer"', 'then bun install, fill assets/PLAN.md'],
      ['--dir ../my-game', 'guess the engine of another folder'],
    ],
  },
  plan: {
    group: 'project',
    summary: 'PLAN.md against recipes and builds: missing, extra, over budget',
    usage: 'check [PLAN.md] [flags]',
    detail:
      'Every planned asset needs a recipe, a build within its triangle budget and the clips it names; every recipe needs a row. Exits 1 on a finding.',
    own: [
      ['--recipes <dir>', "recipe folder (default: the plan's own)"],
      ['--out <dir>', "build folder (default: the engine's import folder)"],
    ],
    examples: [
      ['check', 'assets/PLAN.md (ts23d/PLAN.md for Unity)'],
      ['check assets/PLAN.md --out models --json', 'findings for a script'],
    ],
  },
  concept: {
    group: 'ai',
    summary: 'silhouette sheet of seeded variants, and concept.ts with the image prompts',
    usage: '<recipe.ts|brief.md…> [flags]',
    detail:
      'Writes concept-sheet.png (scored silhouettes) and concept.ts beside the recipe (prompts, seeds, sizes: never overwritten). With an image adapter in t3d.config.ts it also fills those requests; a paid one prints estimated credits first.',
    own: [
      ['--variants <n>', 'silhouettes to compare, 1…64 (default 8)'],
      ['--out <dir>', 'where the sheet goes (default: renders/<name>)'],
      ['--yes-spend', 'allow a run estimated above 50 credits on paid adapters'],
    ],
    examples: [
      ['recipes/dragon/dragon.ts --variants 12', 'READ renders/dragon/concept-sheet.png'],
      ['recipes/wyvern/brief.md', 'prompts from a written brief, before any recipe'],
    ],
  },
  neural: {
    group: 'ai',
    summary: "fill a recipe's model outputs (run), list configured models (ls)",
    usage: 'ls | run <recipe.ts…> [flags]',
    detail:
      'run sends every request the recipe makes and the cache lacks to the adapter t3d.config.ts names, and writes recipes/<name>/neural/<key>/; hits print as =. Up to 5 rounds follow a chain (image → mesh → rig → Blender steps). Paid adapters print estimated credits first. Builds never call a model.',
    flags: ['--require-neural', '--yes-spend', '--allow-bad-input'],
    examples: [
      ['ls', 'which models the adapters offer'],
      [
        'run recipes/wolf_hybrid/wolf_hybrid.ts --require-neural',
        'fail if anything stays unfilled',
      ],
    ],
  },
  finish: {
    group: 'ai',
    summary: 'AI finish layer: control maps, model images, finished GLB, before | after',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes <out>/<asset>/finish/: controls/ (depth, normals, part ids, UVs, albedo), model/, finish_*.png, compare.png, <asset>_finish.glb (LOD0 on its own finish material) and finish.json (provenance, QA). Results are cached in .ts23d/finish/. --hero writes <out>/<asset>/hero/ instead.',
    flags: [
      '--out',
      '--model',
      '--endpoint',
      '--prompt',
      '--negative',
      '--views',
      '--atlas',
      '--timeout',
      '--seed',
      '--force',
      '--hero',
      '--sheet-size',
      '--animations',
      '--no-animations',
      '--require-neural',
    ],
    examples: [
      ['recipes/finish_demo/finish_demo.ts', 'offline mock; READ finish/compare.png'],
      [
        'recipes/oak/oak.ts --model http --endpoint http://127.0.0.1:8188/ts23d-finish --prompt "mossy bark"',
        'your own ComfyUI or diffusers wrapper',
      ],
    ],
  },
  blender: {
    group: 'ai',
    summary: 'look at a Blender step program (review), or keep one Blender open (session)',
    usage: 'review <recipe.ts> --out <dir> | session <command> [flags]',
    detail:
      "review runs the module's BLENDER_REVIEW = { mesh, steps, skeleton? } (or --mesh and --program) and writes clay / wire / weights / poses / turnaround sheets + review.md; never cached. session start --mesh <glb> · run <batch.json> · undo · status · finish --out <program.json> · stop: chained work in one open Blender; finish writes a program, assets come from t3d neural run. Needs Blender (t3d setup tools).",
    own: [
      ['--mesh <glb> --program <json>', 'review any mesh and steps; --skeleton <json> to bind'],
      ['--views <a,b>', 'clay, wire, weights, poses, turnaround; --size <px> per sheet'],
      ['--pose <bone:axis:deg>', 'a pose to show (repeatable)'],
      ['--software-gpu', 'render off the GPU; --scripts <dir>: examples/blender of a checkout'],
      [
        '--out <file>',
        'session finish: the program; --albedo-size, --normal-size, --orm-size <px>',
      ],
      ['--name <n>', 'session: which one; start also takes --idle <min> --undo <n> --threads <n>'],
    ],
    examples: [
      ['review recipes/wolf_hybrid/wolf_hybrid.ts --out review', 'READ review/*.png'],
      ['session start --mesh body.glb', 'then session run steps.json, session finish --out p.json'],
    ],
  },
  setup: {
    group: 'ai',
    summary: 'install the optional tools or a local GPU model tier into ~/.ts23d',
    usage: 'tools | gpu-min | gpu-full [--dry-run]',
    detail:
      'No sudo, idempotent, everything under $TS23D_HOME (default ~/.ts23d; delete the folder to uninstall). tools: Blender as a module, build123d, Godot, basisu, gltfpack. gpu-min needs 8 GB of VRAM, gpu-full 24 GB.',
    own: [['--dry-run', 'print the plan, install nothing']],
    examples: [
      ['tools --dry-run', 'what it would install, and where'],
      ['tools', 'then t3d doctor'],
    ],
  },
  server: {
    group: 'ai',
    summary: 'the reference model server from the setup venv: start, stop, status',
    usage: 'start | stop | status [flags]',
    detail:
      'Runs examples/neural-server in the background on 127.0.0.1; state in $TS23D_HOME/neural/server.pid, output in server.log.',
    own: [
      ['--profile <name|file>', "dummy | rtx3090 | full or a .toml (default: setup's, else dummy)"],
      ['--port <n>', 'default 8190'],
      ['--timeout <s>', 'how long start waits for an answer (default 120)'],
    ],
    examples: [
      ['start --profile dummy', 'no GPU: placeholder models, to try the chain'],
      ['status --json', 'url, pid and models'],
    ],
  },
  doctor: {
    group: 'machine',
    summary: 'what this machine has (tools, GPU, models, server, queue) and how to get the rest',
    usage: '[--json]',
    detail:
      'Read-only. Every missing item prints its fix. Always exits 0: the CPU tier needs none of it.',
    own: [],
    examples: [
      ['', 'the whole report'],
      ['--json', 'the same checks for a script'],
    ],
  },
  queue: {
    group: 'machine',
    summary: 'who holds the CPU, Blender and GPU; run any command in turn',
    usage: 'status | clear <which> | run [flags] -- <command…> | hold -- <command…>',
    detail:
      'Agents on one machine take turns: heavy t3d commands queue by themselves. status shows who runs and who waits. clear drops tickets (it ends no process). run queues any command and returns its exit code. hold drains the machine (all CPU tokens, Blender, GPU), then runs the command alone. T3D_QUEUE=wait | fail | off; off under CI.',
    own: [
      ['clear --stale | --pid <n> | --all', 'tickets of dead owners, of one process, or every one'],
      ['run --cpu <n|all> --blender --gpu', 'what the command needs (default: one CPU token)'],
    ],
    examples: [
      ['status', 'before you wonder why a build waits'],
      ['run --cpu 4 -- bun test', 'your own heavy command, in turn'],
    ],
  },
  mcp: {
    group: 'machine',
    summary: 'the same tools over MCP (stdio), renders returned as images',
    usage: '[--root <dir>] [--out <dir>]',
    detail:
      'Tools: build, shot, hero, blueprint, review, critique, list_recipes, explain_error. Paths stay inside --root and --out. Optional: the CLI with --json does the same.',
    own: [
      ['--root <dir>', 'project root (default: here)'],
      ['--out <dir>', 'output root (default: out)'],
    ],
    examples: [
      ['--root .', 'claude mcp add ts23d -- bunx -p @developerz.ai/ts23d t3d mcp'],
      ['--root ../game --out ../game/models', 'serve another project'],
    ],
  },
} as const satisfies Readonly<Record<string, CommandHelp>>;
