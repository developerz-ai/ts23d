// The commands that read recipes: load each file, then render, measure, tune or list every asset in
// it (`build` and `shot`: build-run.ts). A failing file or asset does not stop a multi-recipe run:
// its coded error joins data[] and the run exits 1. A failed run ends with the command to run next.
// Output layout, one folder per asset (stable paths agents and pipelines can rely on):
//   <out>/<asset>/lod0.glb lod1.glb lod2.glb <asset>.glb (all LODs, MSFT_lod) hero.png thumb.png
//   sheet.png manifest.json · blueprint.png (t3d blueprint) · gaps/ (t3d gaps)
//   icon.png portrait.png rts.png (t3d icon: UI art, one fixed 3/4 high camera)
//   with --variant <v>: hero_<v>.png sheet_<v>.png thumb_<v>.png
//   <out>/<asset>/review/… (t3d review) · <out>/index.json — every asset built into <out>, by name,
//   with its QA verdict (merged with the index already there)

import type { Asset } from '../core/index.ts';
import { DEFAULT_SHEET, type SheetRecipe } from '../material/index.ts';
import { type Args, parseArgs } from './args.ts';
import { recipeThrew } from './load.ts';
import { nextAfter } from './next.ts';
import { prepare } from './prepare.ts';
import type { RenderResult } from './render-cmds.ts';
import { type Failed, finish, printFailed, qaFailed } from './report.ts';
import { walk } from './walk.ts';

/** One asset of a render command → the files it wrote. */
type Render = (asset: Asset, file: string, args: Args, look: SheetRecipe) => Promise<RenderResult>;

/** They draw a pack of full-size images, and would be silent for as long. */
const SLOW: readonly string[] = ['review', 'critique'];

/** Render commands, each loaded when asked for; `paints`: it needs the full trim sheet. */
const RENDERS: Readonly<Record<string, { paints: boolean; load: () => Promise<Render> }>> = {
  hero: {
    paints: true,
    load: async () => {
      const { heroOne } = await import('./render-cmds.ts');
      return (asset, _file, args, look) => heroOne(asset, args, look);
    },
  },
  review: { paints: true, load: async () => (await import('./render-cmds.ts')).reviewOne },
  critique: { paints: true, load: async () => (await import('./critique-cmd.ts')).critiqueOne },
  icon: {
    paints: true,
    load: async () => {
      const { iconOne } = await import('./icon-cmd.ts');
      return (asset, _file, args, look) => iconOne(asset, args, look);
    },
  },
  finish: {
    paints: true,
    load: async () => {
      const { finishOne, heroFinishOne } = await import('./finish-cmd.ts');
      return (asset, _file, args, look) =>
        args.finish?.hero ? heroFinishOne(asset, args, look) : finishOne(asset, args, look);
    },
  },
  blueprint: {
    paints: false,
    load: async () => {
      const { blueprintOne } = await import('./render-cmds.ts');
      return (asset, _file, args) => blueprintOne(asset, args);
    },
  },
  gaps: {
    paints: false,
    load: async () => {
      const { gapsOne } = await import('./gaps-cmd.ts');
      return (asset, _file, args) => gapsOne(asset, args);
    },
  },
};

export async function runRecipes(argv: readonly string[], json: boolean): Promise<number> {
  const args = parseArgs(argv);
  if (args.cmd === 'tune') return tuneAll(args, argv);
  if (args.cmd === 'neural')
    return (await import('./neural-cmd.ts')).neuralMain(args.files, {
      json,
      requireNeural: args.requireNeural,
      allowBadInput: args.allowBadInput,
      yesSpend: args.yesSpend,
    });
  const kind = Object.hasOwn(RENDERS, args.cmd) ? RENDERS[args.cmd] : undefined;
  if (kind) return renderAll(args, argv, kind.paints, await kind.load());
  if (args.cmd === 'list') return listAll(args, argv);
  return (await import('./build-run.ts')).buildAll(args, argv);
}

async function listAll(args: Args, argv: readonly string[]): Promise<number> {
  await prepare(false);
  const listed: { asset: string; file: string }[] = [];
  const failed = await walk(args, (asset, file) => {
    listed.push({ asset: asset.name, file });
  });
  if (!args.json) failed.forEach(printFailed);
  const code = finish(args.json, failed, listed, (l) => console.log(`${l.asset}  ${l.file}`));
  nextAfter(args, argv, failed, []);
  return code;
}

async function renderAll(
  args: Args,
  argv: readonly string[],
  paints: boolean,
  render: Render,
): Promise<number> {
  await prepare(paints);
  const look: SheetRecipe = { ...DEFAULT_SHEET, size: args.sheetSize };
  const rendered: (RenderResult & { readonly file: string })[] = [];
  const failed = await walk(args, async (asset, file) => {
    if (SLOW.includes(args.cmd) && !args.json)
      console.error(`${asset.name}  drawing its close-ups (up to a minute for a heavy asset)`);
    rendered.push({ ...(await render(asset, file, args, look)), file });
  });
  if (!args.json) failed.forEach(printFailed);
  // An undeclared slit is a QA failure: `t3d gaps` exits 1 like `t3d build`.
  // Rejected finishes (T3D_FINISH_*) and QA findings on the finished asset exit 1 too.
  const warned = rendered.filter((r) => r.warnings.length > 0);
  const red = args.cmd === 'gaps' || args.cmd === 'finish' ? warned : [];
  const why = qaFailed(
    red.reduce((n, r) => n + r.warnings.length, 0),
    red.map((r) => r.name),
    'data[].warnings',
  );
  const { printRendered } = await import('./render-cmds.ts');
  const items = rendered.map(({ file: _file, ...r }) => r);
  const code = finish(args.json, failed, items, printRendered, red.length ? why : undefined);
  nextAfter(
    args,
    argv,
    failed,
    red.map((r) => ({ file: r.file })),
  );
  return code;
}

async function tuneAll(args: Args, argv: readonly string[]): Promise<number> {
  const { printTune, tuneFile } = await import('./tune-cmd.ts');
  const runs: Awaited<ReturnType<typeof tuneFile>>[] = [];
  const failed: Failed[] = [];
  for (const file of args.files) {
    try {
      runs.push(await tuneFile(file, args));
    } catch (e) {
      failed.push({ file, error: recipeThrew(e, file, `tuning ${file}`).toJSON() });
    }
  }
  if (!args.json) failed.forEach(printFailed);
  const code = finish(args.json, failed, runs, printTune);
  nextAfter(args, argv, failed, []);
  return code;
}
