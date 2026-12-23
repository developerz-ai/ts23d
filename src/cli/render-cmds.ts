// `t3d hero`, `t3d review` and `t3d blueprint`: beauty renders (raster, or path traced with
// `--quality path [--spp n]`), the AI review pack and the measured blueprint, one folder per asset.
//   <out>/<asset>/hero.png · blueprint.png
//   <out>/<asset>/review/{hero,sheet,detail_1,detail_2,lods,backs,poses*}.png review.md review.json
//   (*poses.png only for skinned assets)

import { dirname, join, relative, resolve } from 'node:path';
import { type Asset, Ts23dError } from '../core/index.ts';
import { lodColourWarnings, poseFrames } from '../qa/index.ts';
import {
  beauty,
  blueprint,
  pathHeroThreaded,
  poseStrip,
  type ReviewWarning,
  reviewPack,
} from '../render/index.ts';
import type { Args } from './args.ts';
import { compileOnce } from './compile-cache.ts';
import { writeInto } from './out-lock.ts';
import { grantedCpu } from './queue/index.ts';
import { type SheetSource, sheetOf } from './run-sheets.ts';
import { runnable } from './runnable.ts';
import { outDir, writeWhole } from './write-file.ts';

export interface RenderResult {
  readonly name: string;
  readonly files: readonly string[];
  readonly warnings: readonly ReviewWarning[];
}

/** `--variant` applies to the assets that declare it; the others render their default paint. */
export const variantOf = (asset: Asset, args: Args): string | undefined =>
  args.variant !== undefined && asset.variants?.[args.variant] ? args.variant : undefined;

/** A `--variant` no asset in the file declares is a typo: fail with the names that exist. */
export function wantVariant(assets: readonly Asset[], args: Args, file: string): void {
  if (args.variant === undefined || assets.some((a) => variantOf(a, args))) return;
  const known = assets.flatMap((a) => Object.keys(a.variants ?? {}).map((v) => `${a.name}:${v}`));
  throw new Ts23dError('T3D_RECIPE_INVALID', {
    cause: `no asset in ${file} declares variant '${args.variant}'`,
    fix: known.length
      ? `pick one of: ${known.join(', ')}`
      : 'declare it: defineAsset({ paint: { body: "#rrggbb" }, variants: { name: { body: "#rrggbb" } } })',
  });
}

export async function heroOne(asset: Asset, args: Args, look: SheetSource): Promise<RenderResult> {
  const dir = await outDir(args.out, asset.name);
  const variant = variantOf(asset, args);
  const path = join(dir, variant ? `hero_${variant}.png` : 'hero.png');
  const lod0 = compileOnce(asset, { lod: 0, ...(variant ? { variant } : {}) });
  const sheet = sheetOf(look, lod0);
  // Under the queue the tracer uses the CPU tokens it was granted (same bytes at any count); it
  // takes 256 at most.
  const granted = grantedCpu();
  const threads = granted === undefined ? undefined : Math.min(256, granted);
  const png =
    args.quality === 'path'
      ? await pathHeroThreaded(lod0, {
          ...args.render,
          sheet,
          ...(args.spp !== undefined ? { spp: args.spp } : {}),
          ...(threads !== undefined ? { threads } : {}),
        })
      : beauty(lod0, { ...args.render, sheet });
  await writeInto(dir, [[path, png]]);
  return { name: asset.name, files: [path], warnings: [] };
}

/** `t3d blueprint`: measured orthographic views, joints coloured by their QA verdict. */
export async function blueprintOne(asset: Asset, args: Args): Promise<RenderResult> {
  const dir = await outDir(args.out, asset.name);
  const variant = variantOf(asset, args);
  const lod0 = compileOnce(asset, { lod: 0, ...(variant ? { variant } : {}) });
  const path = join(dir, variant ? `blueprint_${variant}.png` : 'blueprint.png');
  await writeInto(dir, [[path, blueprint(lod0)]]);
  return { name: asset.name, files: [path], warnings: [] };
}

/** The dossier: README.md next to the recipe (recipes/<name>/), else a legacy refs/<name>.md. */
async function refsFor(name: string, recipe: string): Promise<string | undefined> {
  for (const p of [
    join(dirname(resolve(recipe)), 'README.md'),
    join(dirname(resolve(recipe)), '..', 'refs', `${name}.md`),
    resolve('refs', `${name}.md`),
  ])
    if (await Bun.file(p).exists()) return relative(process.cwd(), p) || p;
  return undefined;
}

export async function reviewOne(
  asset: Asset,
  recipe: string,
  args: Args,
  look: SheetSource,
): Promise<RenderResult> {
  const dir = await outDir(args.out, asset.name, 'review');
  const refs = await refsFor(asset.name, recipe);
  const lods = ([0, 1, 2] as const).map((lod) => compileOnce(asset, { lod }));
  const pack = reviewPack(asset, {
    ...args.render,
    lods,
    warnings: lodColourWarnings(lods),
    ...('albedo' in look ? { sheet: look } : { sheetRecipe: look }),
    ...(refs ? { refs } : {}),
  });
  // Skinned assets: ROM extremes + gait frames at LOD1, so deformation is judged too (slice 10).
  const lod1 = compileOnce(asset, { lod: 1 });
  const frames = lod1.skeleton ? poseFrames(lod1) : [];
  const out = new Map(pack.files);
  if (frames.length > 0)
    out.set('poses.png', poseStrip(lod1, frames, { sheet: sheetOf(look, lod1) }));
  const files: string[] = [];
  for (const [name, bytes] of out) {
    const path = join(dir, name);
    await writeWhole(path, bytes);
    files.push(path);
  }
  return { name: asset.name, files, warnings: pack.metrics.warnings };
}

export function printRendered(r: RenderResult): void {
  console.log(
    `${r.name}  ${r.warnings.length ? `${r.warnings.length} warning(s)` : 'no warnings'}`,
  );
  for (const f of r.files) console.log(`  → ${f}`);
  for (const w of r.warnings)
    console.log(`  ! ${w.code}: ${w.message}\n    fix: ${runnable(w.fix)}`);
}
