// The images of `t3d build` and `t3d shot`: hero.png (build only), sheet.png and thumb.png, of LOD0
// and the far LOD2 whatever --lods builds (D559), in the livery --variant names. Drawn here,
// written by the caller: a helper process (part.ts) draws them for the build that asked.

import type { Asset, CompiledAsset, Lod } from '../core/index.ts';
import { DEFAULT_SHEET, materialsOf, type PaintedSheet, sheetFor } from '../material/index.ts';
import { beauty, contactSheet, previewSheet, thumbnail } from '../render/index.ts';
import type { Args } from './args.ts';
import { compileOnce } from './compile-cache.ts';
import { variantOf } from './render-cmds.ts';

/** One image: its key in manifest.json `files`, its file name, its bytes. */
export interface Look {
  readonly key: 'hero' | 'sheet' | 'thumb';
  readonly file: string;
  readonly png: Uint8Array;
}

/** Does this command draw anything? */
export const wantsLooks = (args: Args): boolean => args.cmd === 'shot' || args.shot;

/**
 * Every image, in manifest order. `lods` (what the build compiled) and `painted` (their sheet) are
 * reused where they are what a helper would make for itself: the pictures must not depend on who drew them.
 */
export function drawLooks(
  asset: Asset,
  args: Args,
  lods: readonly CompiledAsset[] = [],
  painted?: PaintedSheet,
): Look[] {
  if (!wantsLooks(args)) return [];
  const variant = variantOf(asset, args);
  // Reuse a LOD this build compiled only when it is that LOD: `--lods 1,2` has no LOD0.
  const at = (lod: Lod): CompiledAsset =>
    variant
      ? compileOnce(asset, { lod, variant })
      : (lods.find((a) => a.lod === lod) ?? compileOnce(asset, { lod }));
  const look = (key: Look['key'], png: Uint8Array): Look => ({
    key,
    file: variant ? `${key}_${variant}.png` : `${key}.png`,
    png,
  });
  const top = at(0);
  const looks: Look[] = [];
  if (args.cmd === 'build') {
    const own = materialsOf(top).join() === materialsOf(lods).join();
    const sheet =
      painted && own ? painted : sheetFor(top, { ...DEFAULT_SHEET, size: args.sheetSize });
    looks.push(look('hero', beauty(top, { ...args.render, sheet })));
  }
  // Base colour as in the hero (D297): compile first, the preview sheet follows the materials.
  const far = at(2);
  const tones = previewSheet([top, far]);
  looks.push(look('sheet', contactSheet(top, { far, sheet: tones })));
  looks.push(look('thumb', thumbnail(top, { sheet: tones })));
  return looks;
}
