// The trim sheet of a `t3d build` run. Every asset is painted its OWN sheet (the built-ins plus the
// project materials it maps onto: `sheetFor`), so what one asset looks like never depends on which
// other recipes the run loaded (D299). `bind` says how an asset's GLBs reference it:
//   --sheet embed     the asset's sheet inside each GLB
//   --sheet external  <out>/trim_sheet_*.png, shared by the run's assets while their materials fit
//                     on one sheet (it holds all of them); an asset with a material on a row an
//                     earlier asset of the run holds gets <out>/<asset>/trim_sheet_*.png instead.
//                     sheet-owners.ts records what the shared sheet shows, so a LATER run into the
//                     same --out never repaints a row an earlier run's GLBs still show (D340), and
//                     repaints it when a material it holds was edited; an asset that would need the
//                     shared sheet repainted with a material this run cannot paint gets its own too
// The shared sheet is painted when its first material needs it, then once more at the end of the run
// (`flush`) whatever number of later assets added a row. `sheetOf` lets a render command take either
// a painted sheet or the recipe to paint the asset's.

import { join } from 'node:path';
import { type CompiledAsset, isTs23dError } from '../core/index.ts';
import { SHEET_MAPS, type SheetBinding, sheetFileName, sheetPngs } from '../export/index.ts';
import {
  DEFAULT_SHEET,
  materialOf,
  materialsOf,
  type PaintedSheet,
  type SheetRecipe,
  type StripId,
  sheetFor,
  sheetWith,
  stripRow,
} from '../material/index.ts';
import type { Args } from './args.ts';
import { withOutLock } from './out-lock.ts';
import { type Owners, readOwners, texelsOf, writeOwners } from './sheet-owners.ts';
import { outDir, writeWhole } from './write-file.ts';

/** A painted sheet to use as given, or the recipe (size) to paint each asset's own from. */
export type SheetSource = PaintedSheet | SheetRecipe;

export const sheetOf = (
  source: SheetSource,
  assets: CompiledAsset | readonly CompiledAsset[],
): PaintedSheet => ('albedo' in source ? source : sheetFor(assets, source));

export interface BoundSheet {
  /** What the asset's GLBs carry or point at. */
  readonly binding: SheetBinding;
  /** The asset's own sheet, painted: what its hero shows. */
  readonly painted: PaintedSheet;
}

export interface RunSheets {
  /** Paint one asset's sheet and bind its GLBs in `dir`; writes the PNGs the binding names. */
  bind(dir: string, lods: readonly CompiledAsset[]): Promise<BoundSheet>;
  /** Paint the shared sheet with the rows added since it was written. Call once, after the run. */
  flush(): Promise<void>;
}

async function writeSheet(dir: string, sheet: PaintedSheet): Promise<void> {
  const pngs = sheetPngs(sheet);
  await outDir(dir);
  for (const map of SHEET_MAPS) await writeWhole(join(dir, sheetFileName(map)), pngs[map]);
}

/** Whether this process can paint `id` (a later run may not load the recipe that defined it). */
function paintable(id: string): boolean {
  try {
    materialOf(id as StripId);
    return true;
  } catch (e) {
    if (isTs23dError(e) && e.code === 'T3D_MATERIAL_UNKNOWN') return false;
    throw e;
  }
}

async function sheetExists(out: string): Promise<boolean> {
  for (const map of SHEET_MAPS)
    if (!(await Bun.file(join(out, sheetFileName(map))).exists())) return false;
  return true;
}

export function runSheets(args: Pick<Args, 'out' | 'sheet' | 'sheetSize'>): RunSheets {
  const recipe: SheetRecipe = { ...DEFAULT_SHEET, size: args.sheetSize };
  /** This run painted the shared sheet: rows added from now on wait for `flush`. */
  let wrote = false;
  let pending = false;

  const paintShared = async (rows: ReadonlyMap<number, string>): Promise<void> => {
    const ids = [...rows.values()];
    const sheet = sheetWith(ids, recipe);
    await writeSheet(args.out, sheet);
    const texels = texelsOf(sheet, [...rows.keys()]);
    await writeOwners(args.out, { size: args.sheetSize, rows, texels });
  };

  /** Give the asset its rows on the shared sheet; undefined, or why it cannot have them. */
  const share = async (ids: readonly string[], painted: PaintedSheet) => {
    const exists = await sheetExists(args.out);
    const prior: Owners = await readOwners(args.out);
    if (ids.some((id) => (prior.rows.get(stripRow(id)) ?? id) !== id))
      return 'a material of it holds a trim-sheet row another asset in this --out holds';
    const mine = texelsOf(painted, ids.map(stripRow));
    const rows = new Map(prior.rows);
    for (const id of ids) rows.set(stripRow(id), id);
    // A sheet from before owners were recorded counts as this size: only growth repaints it.
    const fits = exists && (prior.size || args.sheetSize) === args.sheetSize;
    const grown = rows.size > prior.rows.size;
    const edited = [...mine].some(([k, h]) => (prior.texels.get(k) ?? h) !== h);
    const unknown = [...mine.keys()].some((k) => !prior.texels.has(k));
    if (fits && !grown && !edited && !unknown) return undefined;
    const missing = [...rows.values()].find((id) => !paintable(id));
    if (missing !== undefined) {
      // Nothing says the sheet is out of date, only that its texels were never recorded.
      if (fits && !grown && !edited) return undefined;
      return `the shared sheet holds '${missing}', which this run does not define, and would have to be painted again`;
    }
    if (wrote && fits && !edited) {
      // Claimed now, so no other run takes the row; without texels it reads as not painted yet.
      await writeOwners(args.out, { size: args.sheetSize, rows, texels: prior.texels });
      pending = true;
      return undefined;
    }
    await paintShared(rows);
    wrote = true;
    return undefined;
  };

  return {
    async bind(dir, lods) {
      const painted = sheetFor(lods, recipe);
      if (args.sheet === 'embed') return { binding: painted, painted };
      await outDir(args.out);
      const why = await withOutLock(args.out, () => share(materialsOf(lods), painted));
      if (why === undefined)
        return { binding: { external: true, prefix: '../trim_sheet' }, painted };
      console.error(
        `${lods[0]?.name ?? dir}: ${why}; its sheet is written beside its GLBs (${join(dir, 'trim_sheet_*.png')})`,
      );
      await writeSheet(dir, painted);
      return { binding: { external: true, prefix: 'trim_sheet' }, painted };
    },
    async flush() {
      if (!pending) return;
      pending = false;
      await withOutLock(args.out, async () => paintShared((await readOwners(args.out)).rows));
    },
  };
}
