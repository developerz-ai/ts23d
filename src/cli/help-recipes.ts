// Help of the commands that read a recipe: the daily loop, then closer looks and measurements.

import type { CommandHelp } from './help-types.ts';

const CAMERA = ['--size', '--az', '--el', '--fov'] as const;
const R = 'recipes/t34/t34.ts';

export const RECIPE_HELP = {
  build: {
    group: 'loop',
    summary: 'GLB × 3 LODs, every QA gate, hero.png, sheet.png; --watch rebuilds on save',
    usage: '<recipe.ts|folder…> [flags]',
    detail:
      'Compiles each asset at LOD 0-2, runs every QA gate (per LOD, across the LOD chain, budget.draws) and writes <out>/<asset>/: lod0/1/2.glb, <asset>.glb (all LODs), hero.png, sheet.png, thumb.png, manifest.json. Every finding prints its code and a fix. A folder means its recipes: <dir>/<name>/<name>.ts and <dir>/<name>.ts.',
    flags: [
      '--out',
      '--watch',
      '--lods',
      '--profile',
      '--sheet',
      '--sheet-size',
      '--no-shot',
      '--animations',
      '--no-animations',
      '--physics',
      '--no-sounds',
      '--variant',
      ...CAMERA,
      '--require-neural',
    ],
    examples: [
      [`${R} --out out`, 'build it, then READ out/t34/sheet.png'],
      ['--watch assets --out models --profile godot', 'rebuild into a game on every save'],
    ],
  },
  shot: {
    group: 'loop',
    summary: 'contact sheet only (six views on a metre grid): the fast look',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Compiles, runs QA and writes <out>/<asset>/sheet.png, thumb.png and manifest.json; no GLB, no hero.',
    flags: [
      '--out',
      '--variant',
      '--lods',
      '--animations',
      '--no-animations',
      '--no-sounds',
      '--require-neural',
    ],
    examples: [
      [`${R} --out renders`, 'READ renders/t34/sheet.png'],
      [
        'recipes/roadster_v10/roadster_v10.ts --variant sun_yellow',
        'the same views in another livery',
      ],
    ],
  },
  hero: {
    group: 'loop',
    summary: 'beauty render only (3/4 product shot, textured, shadowed)',
    usage: '<recipe.ts…> [flags]',
    detail: "Writes <out>/<asset>/hero.png from the asset's own hero view, or the camera you pass.",
    flags: [
      '--out',
      ...CAMERA,
      '--quality',
      '--spp',
      '--variant',
      '--sheet-size',
      '--require-neural',
    ],
    examples: [
      [`${R} --az 145 --el 25`, 'look at it from the rear'],
      [`${R} --quality path --spp 64`, 'path traced, for judging light and materials'],
    ],
  },
  blueprint: {
    group: 'loop',
    summary: 'measured drawing: metre grid, L×W×H, measures green or red, joints, 1.8 m figure',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes <out>/<asset>/blueprint.png: side, front and top at one scale with every real.measures entry (green in tolerance, red out) and every joint (green fits, red does not).',
    flags: ['--out', '--variant', '--require-neural'],
    examples: [
      [`${R} --out renders`, 'READ renders/t34/blueprint.png when a measure fails'],
      [`${R} --json`, 'the path of the drawing, for a script'],
    ],
  },
  review: {
    group: 'loop',
    summary: 'review pack: hero, sheet, close-ups, LOD strip, review.md to follow',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes <out>/<asset>/review/: hero.png, sheet.png, detail_1/2.png, lods.png, backs.png (faces an engine would not draw), poses.png (skinned assets), review.json (image metrics with warnings) and review.md, the checklist to answer.',
    flags: ['--out', ...CAMERA, '--sheet-size', '--require-neural'],
    examples: [
      [`${R} --out review`, 'READ review/t34/review/*.png, then follow review.md'],
      [`${R} --size 800x450 --sheet-size 1024`, 'a quicker, smaller pack'],
    ],
  },
  critique: {
    group: 'look',
    summary: 'scored-review pack: raking light, LOD pair, rubric, calibrated scores',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes <out>/<asset>/critique/: hero.png and sheet.png (the committed out/ renders), raking light, LOD0 | LOD2, value / silhouette / detail maps, refs.md, rubric.md, calibrated.json and critique.template.json; fill the template into out/<asset>/critique.json.',
    flags: ['--out', ...CAMERA, '--sheet-size', '--require-neural'],
    examples: [
      [`${R} --out review`, 'READ review/t34/critique/rubric.md and score it'],
      [`${R} --json`, 'warnings (drift from committed renders, inflated scores) for a script'],
    ],
  },
  gaps: {
    group: 'look',
    summary: 'slits you can see light through, ringed and zoomed',
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes <out>/<asset>/gaps/: overlay.png (undeclared slits red, declared blue), zoom_<i>.png (worst first) and gaps.json. Exits 1 on an undeclared slit, like t3d build.',
    flags: ['--out', '--require-neural'],
    examples: [
      [`${R} --out renders`, 'READ renders/t34/gaps/overlay.png when the gaps gate fails'],
      [`${R} --json`, 'every slit: parts, width, length, depth, position'],
    ],
  },
  icon: {
    group: 'look',
    summary: 'UI art: icon.png 256², portrait.png 512², rts.png 64²',
    usage: '<recipe.ts…> [flags]',
    detail:
      "One fixed 3/4 high camera and studio light for every asset; the portrait frames art.focal, or the top. Warns when a 'team' paint slot covers under 8% of the RTS view.",
    flags: ['--out', '--variant', '--sheet-size', '--require-neural'],
    examples: [
      ['recipes/rts_tank/rts_tank.ts --out ui', 'ui/rts_tank/{icon,portrait,rts}.png'],
      ['recipes/rts_tank/rts_tank.ts --variant blue', 'the blue team'],
    ],
  },
  tune: {
    group: 'look',
    summary: "fit tune.params to the asset's objectives (reference masks, sizes)",
    usage: '<recipe.ts…> [flags]',
    detail:
      'Writes tune.json (commit it: the recipe reads it with ctx.tuned), tune-report.md and tune-strip.png beside the recipe. The same seed and evals give the same tune.json. See docs/idea/20-tuning.md.',
    flags: ['--evals', '--seed', '--method', '--sheet-size'],
    examples: [
      ['recipes/tune_demo/tune_demo.ts', 'READ tune-strip.png: before | after'],
      ['recipes/tune_demo/tune_demo.ts --evals 400 --seed 2', 'a longer search from another start'],
    ],
  },
  list: {
    group: 'look',
    summary: 'the assets each recipe exports',
    usage: '<recipe.ts|folder…>',
    detail: 'Prints one line per asset: its name and the file that exports it.',
    flags: [],
    examples: [
      ['recipes', 'every recipe in the folder'],
      ['assets --json', '[{ asset, file }] for a script'],
    ],
  },
  explain: {
    group: 'look',
    summary: 'an error code in full: what throws it, its cause, its fix',
    usage: '<T3D_CODE…> [--json]',
    detail:
      'Reads docs/architecture/errors.md, which ships with the package. The T3D_ prefix and upper case are optional.',
    own: [],
    examples: [
      ['T3D_QA_FLOATING_PARTS', 'why the gate failed and how to fix it'],
      ['qa_gaps recipe_threw', 'two codes, short form'],
    ],
  },
} as const satisfies Readonly<Record<string, CommandHelp>>;
