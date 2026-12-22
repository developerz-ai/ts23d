// Every asset of every recipe file on the line, in order. A failing file or asset does not stop the
// run: its coded error is noted and the walk goes on.

import { type Asset, Ts23dError } from '../core/index.ts';
import type { Args } from './args.ts';
import { emptyRecipeDirs, entriesOf } from './entries.ts';
import { loadAssets, recipeThrew } from './load.ts';
import { provideRecipeNeural } from './neural-store.ts';
import { wantVariant } from './render-cmds.ts';
import type { Failed } from './report.ts';

const duplicate = (name: string, first: string, again: string): Ts23dError =>
  new Ts23dError('T3D_ASSET_DUPLICATE', {
    cause: `two assets are named '${name}' (${first}${first === again ? '' : ` and ${again}`}); both would write <out>/${name}/`,
    fix: `rename one: defineAsset({ name: '${name}_2', … }) — asset names are folder and index keys`,
  });

/** The failure of one asset, as data[] carries it. */
export const failedAsset = (e: unknown, file: string, asset: string): Failed => ({
  file,
  asset,
  error: recipeThrew(e, file, `${asset}'s build()`).toJSON(),
});

/** Run `each` on every asset; resolves to what failed (a load, a duplicate name, a throw). */
export async function walk(
  args: Args,
  each: (asset: Asset, file: string) => Promise<void> | void,
): Promise<Failed[]> {
  const failed: Failed[] = [];
  const seen = new Map<string, string>();
  for (const { dir, error } of emptyRecipeDirs(args.files))
    failed.push({ file: dir, error: error.toJSON() });
  for (const file of entriesOf(args.files)) {
    let assets: Asset[];
    let neural: Awaited<ReturnType<typeof provideRecipeNeural>>;
    try {
      assets = await loadAssets(file);
      wantVariant(assets, args, file);
      // The recipe's committed neural cache (ADR 014): offline; a miss is a CPU-tier fallback.
      neural = await provideRecipeNeural(
        file,
        assets.map((a) => a.name),
        args.requireNeural,
      );
    } catch (e) {
      failed.push({ file, error: recipeThrew(e, file, `loading ${file}`).toJSON() });
      continue;
    }
    for (const asset of assets) {
      const twin = seen.get(asset.name);
      if (twin !== undefined) {
        failed.push({ file, asset: asset.name, error: duplicate(asset.name, twin, file).toJSON() });
        continue;
      }
      seen.set(asset.name, file);
      try {
        await each(asset, file);
      } catch (e) {
        failed.push(failedAsset(e, file, asset.name));
      }
    }
    if (!args.json)
      for (const n of neural.notices()) console.error(`${n.code}: ${n.message}\n  fix: ${n.fix}`);
  }
  return failed;
}
