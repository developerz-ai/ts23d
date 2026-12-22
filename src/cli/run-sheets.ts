// The trim sheet of a `t3d build` run. Every asset is painted its OWN sheet (the built-ins plus the
// project materials it maps onto: `sheetFor`), so what one asset looks like never depends on which
// other recipes the run loaded (D299). `bind` says how an asset's GLBs reference it:
//   --sheet embed     the asset's sheet inside each GLB
//   --sheet external  <out>/trim_sheet_*.png, shared by the assets in --out while their materials
//                     fit on one sheet; an asset with a material on a row another asset there holds
//                     gets <out>/<asset>/trim_sheet_*.png instead. sheet-owners.ts records what the
//                     shared sheet shows, so no run repaints a row another asset's GLBs show (D340)
// One rule keeps the shared sheet true for any number of runs, stopped anywhere: under the lock of
// --out an asset's own rows are laid over the sheet that is there, every other row keeps the texels
// it has, and only then may a GLB that needs those rows be written. `sheetOf` lets a render command
// take either a painted sheet or the recipe to paint the asset's.

import { join } from 'node:path';
import { type CompiledAsset, encodePng, isTs23dError } from '../core/index.ts';
import {
  SHEET_MAPS,
  type SheetBinding,
  type SheetMap,
  sheetFileName,
  sheetPngs,
} from '../export/index.ts';
import {
  DEFAULT_SHEET,
  decodePng,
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
import { usage } from './flags.ts';
import { withOutLock } from './out-lock.ts';
import {
  type Owners,
  ownersFile,
  RESIZING,
  readOwners,
  rowBytes,
  texelsOf,
} from './sheet-owners.ts';
import { type FileToWrite, outDir, writeTogether } from './write-file.ts';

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
  /** The PNGs of a sheet of its own, to write with its GLBs; none when it shares one. */
  readonly files: readonly FileToWrite[];
}

export interface RunSheets {
  /** Paint one asset's sheet and bind its GLBs in `dir`. The shared sheet shows it on return. */
  bind(dir: string, lods: readonly CompiledAsset[]): Promise<BoundSheet>;
}

type Pngs = Readonly<Record<SheetMap, Uint8Array>>;

const sheetFiles = (dir: string, pngs: Pngs): FileToWrite[] =>
  SHEET_MAPS.map((map) => [join(dir, sheetFileName(map)), pngs[map]]);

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

/** `painted` with `rows` as the sheet in `out` shows them. */
async function overDisk(
  out: string,
  painted: PaintedSheet,
  rows: readonly number[],
): Promise<Pngs> {
  const bytes = rowBytes(painted.size);
  const map = async (m: SheetMap): Promise<Uint8Array> => {
    const file = join(out, sheetFileName(m));
    const changed = (why: string): never => {
      throw usage(
        `${file} is not the ${painted.size}² sheet t3d wrote (${why})`,
        `delete ${out} and build every asset in it again`,
      );
    };
    const { width, height, data } = decodePng(await Bun.file(file).bytes(), changed);
    if (width !== painted.size || height !== painted.size) changed(`${width}×${height}`);
    const texels = new Uint8Array(painted[m]);
    for (const r of rows) texels.set(data.subarray(r * bytes, (r + 1) * bytes), r * bytes);
    return encodePng(painted.size, painted.size, texels);
  };
  return { albedo: await map('albedo'), normal: await map('normal'), orm: await map('orm') };
}

export function runSheets(args: Pick<Args, 'out' | 'sheet' | 'sheetSize'>): RunSheets {
  const { out, sheetSize: size } = args;
  const recipe: SheetRecipe = { ...DEFAULT_SHEET, size };

  /** Put the asset's rows on the shared sheet; undefined, or why it cannot have them. */
  const share = async (ids: readonly string[], painted: PaintedSheet) => {
    const prior: Owners = await readOwners(out);
    if (ids.some((id) => (prior.rows.get(stripRow(id)) ?? id) !== id))
      return 'a material of it holds a trim-sheet row another asset in this --out holds';
    const mine = texelsOf(painted, ids.map(stripRow));
    const exists = await sheetExists(out);
    // A sheet from before owners were recorded counts as this size.
    const fits = exists && (prior.size || size) === size;
    if (fits && [...mine].every(([k, texels]) => prior.texels.get(k) === texels)) return undefined;
    const others = new Map(prior.rows);
    for (const id of ids) others.delete(stripRow(id));
    const rows = new Map([...others, ...ids.map((id) => [stripRow(id), id] as const)]);
    let pngs: Pngs;
    let texels = new Map([...prior.texels, ...mine]);
    if (others.size === 0) pngs = sheetPngs(painted);
    else if (fits) pngs = await overDisk(out, painted, [...others.keys()]);
    else {
      // No texels of this size to keep: every row has to be painted.
      const missing = [...others.values()].find((id) => !paintable(id));
      if (missing !== undefined)
        return `the shared sheet holds '${missing}', which this run does not define, and would have to be painted again`;
      const whole = sheetWith([...rows.values()], recipe);
      pngs = sheetPngs(whole);
      texels = texelsOf(whole, [...rows.keys()]);
    }
    // The record first says of every row about to change that what it shows is not known, or that the
    // whole sheet is about to, and last what is there: a run stopped between leaves rows that are
    // painted again, never a false record.
    const kept = new Map([...prior.texels].filter(([k, hash]) => texels.get(k) === hash));
    if (prior.size && (!fits || kept.size < prior.texels.size))
      await writeTogether([
        ownersFile(out, { ...prior, size: fits ? prior.size : RESIZING, texels: kept }),
      ]);
    await writeTogether([...sheetFiles(out, pngs), ownersFile(out, { size, rows, texels })]);
    return undefined;
  };

  return {
    async bind(dir, lods) {
      const painted = sheetFor(lods, recipe);
      if (args.sheet === 'embed') return { binding: painted, painted, files: [] };
      await outDir(out);
      const why = await withOutLock(out, () => share(materialsOf(lods), painted));
      if (why === undefined)
        return { binding: { external: true, prefix: '../trim_sheet' }, painted, files: [] };
      console.error(
        `${lods[0]?.name ?? dir}: ${why}; its sheet is written beside its GLBs (${join(dir, 'trim_sheet_*.png')})`,
      );
      const files = sheetFiles(dir, sheetPngs(painted));
      return { binding: { external: true, prefix: 'trim_sheet' }, painted, files };
    },
  };
}
