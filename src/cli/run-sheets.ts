// The trim sheet of a `t3d build` run. Every asset is painted its OWN sheet (the built-ins plus the
// project materials it maps onto: `sheetFor`), so what one asset looks like never depends on which
// other recipes the run loaded (D299). `bind` says how an asset's GLBs reference it:
//   --sheet embed     the asset's sheet inside each GLB
//   --sheet external  <out>/trim_sheet_even_*.png, shared by the assets in --out while their materials
//                     fit on one sheet; an asset with a material on a row another asset there holds
//                     gets <out>/<asset>/trim_sheet_even_*.png instead. sheet-owners.ts records what the
//                     shared sheet shows, so no run repaints a row another asset's GLBs show (D340)
// One rule keeps the shared sheet true for any number of runs, stopped anywhere: under the lock of
// --out an asset's own rows are laid over the sheet that is there, every other row keeps the texels
// it has, and only then may a GLB that needs those rows be written. What is written is the raised
// sheet (material/raised-sheet.ts), which the vertex colours of these GLBs go with. The sheet of an
// older ts23d in --out has other names, so it stays, and so do the GLBs that point at it. `sheetOf`
// lets a render command take either a painted sheet or the recipe to paint the asset's.

import { join } from 'node:path';
import { type CompiledAsset, isTs23dError } from '../core/index.ts';
import {
  provideSheetPngs,
  SHEET_MAPS,
  SHEET_PREFIX,
  type SheetBinding,
  type SheetMap,
  sheetFileName,
} from '../export/index.ts';
import {
  DEFAULT_SHEET,
  decodePng,
  materialOf,
  materialsOf,
  type PaintedSheet,
  paintedRegions,
  raisedSheet,
  raisesOf,
  type SheetRecipe,
  type StripId,
  sheetFor,
  sheetWith,
  stripRow,
} from '../material/index.ts';
import type { Args } from './args.ts';
import { usage } from './flags.ts';
import { withOutLock } from './out-lock.ts';
import type { Pngs } from './sheet-file.ts';
import {
  type Owners,
  outdated,
  ownersFile,
  RESIZING,
  readOwners,
  withUser,
} from './sheet-owners.ts';
import { type EncodedSheet, encodeSheet, storeFor } from './sheet-paint.ts';
import type { SheetStore } from './sheet-store.ts';
import { type Maps, rowTexels } from './sheet-texels.ts';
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
  /** The PNGs of a sheet of its own, to write with its GLBs; none when it shares one. */
  readonly files: readonly FileToWrite[];
}

export interface RunSheets {
  /** Told when an asset has compiled: a first build then draws and paints for seconds. */
  soon?(): void;
  /** Bind an asset's GLBs in `dir` to its sheet. The shared sheet shows its rows on return. */
  bind(dir: string, lods: readonly CompiledAsset[]): Promise<BoundSheet>;
}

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

const filesIn = async (out: string): Promise<Pngs> => {
  const file = (m: SheetMap) => Bun.file(join(out, sheetFileName(m))).bytes();
  return { albedo: await file('albedo'), normal: await file('normal'), orm: await file('orm') };
};

/** The maps of the sheet in `out`. */
async function mapsIn(out: string, size: number): Promise<Maps> {
  const map = async (m: SheetMap): Promise<Uint8Array> => {
    const file = join(out, sheetFileName(m));
    const changed = (why: string): never => {
      throw usage(
        `${file} is not the ${size}² sheet t3d wrote (${why})`,
        `delete ${out} and build every asset in it again`,
      );
    };
    const { width, height, data } = decodePng(await Bun.file(file).bytes(), changed);
    if (width !== size || height !== size) changed(`${width}×${height}`);
    return data;
  };
  return { albedo: await map('albedo'), normal: await map('normal'), orm: await map('orm') };
}

const same = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean =>
  [...a].every(([k, texels]) => b.get(k) === texels);

/** `store`: sheets kept between runs; `say` is told before the seconds of painting. */
export function runSheets(
  args: Pick<Args, 'out' | 'sheet' | 'sheetSize'>,
  store?: SheetStore,
  say?: () => void,
): RunSheets {
  const { out, sheetSize: size } = args;
  const recipe: SheetRecipe = { ...DEFAULT_SHEET, size };

  /** Put the asset's rows on the shared sheet; undefined, or why it cannot have them. */
  const share = async (asset: string, ids: readonly string[], painted: PaintedSheet) => {
    const prior: Owners = await readOwners(out);
    if (ids.some((id) => (prior.rows.get(stripRow(id)) ?? id) !== id))
      return 'a material of it holds a trim-sheet row another asset in this --out holds';
    const mine = ids.map(stripRow);
    const by = raisesOf(painted);
    const raises = new Map(mine.map((r) => [`${r}`, `${by.at(r) ?? ''}`]));
    const users = withUser(prior.users, asset, raises);
    /** The sheet is as it has to be: only who shows it may be new. */
    const unchanged = async (): Promise<undefined> => {
      const [file, text] = ownersFile(out, { ...prior, users });
      if (text !== ownersFile(out, prior)[1]) await writeTogether([[file, text]]);
    };
    const exists = await sheetExists(out);
    // A sheet from before owners were recorded counts as this size.
    const fits = exists && (prior.size || size) === size;
    const base = fits ? await storeFor(painted, store)?.base() : undefined;
    if (base !== undefined) {
      // Known without painting a built-in row. Else encodeSheet finds out, and keeps it.
      const now = rowTexels(paintedRegions(painted, []), size, mine);
      if (same(now.set('base', base), prior.texels)) return unchanged();
    }
    const others = new Map(prior.rows);
    for (const r of mine) others.delete(r);
    const rows = new Map([...others, ...ids.map((id) => [stripRow(id), id] as const)]);
    let sheet: EncodedSheet;
    if (others.size === 0 || fits) {
      const theirs = others.size
        ? {
            rows: [...others.keys()],
            recorded: prior.texels,
            files: () => filesIn(out),
            maps: () => mapsIn(out, size),
          }
        : undefined;
      sheet = await encodeSheet(painted, mine, { store, theirs, say });
    } else {
      // No texels of this size to keep: every row has to be painted.
      const missing = [...others.values()].find((id) => !paintable(id));
      if (missing !== undefined)
        return `the shared sheet holds '${missing}', which this run does not define, and would have to be painted again`;
      const whole = raisedSheet(sheetWith([...rows.values()], recipe));
      sheet = await encodeSheet(whole, [...rows.keys()], { store, say });
    }
    const { texels } = sheet;
    if (fits && same(texels, prior.texels)) return unchanged();
    const pngs = await sheet.pngs();
    // The record first says of every row about to change that what it shows is not known, or that the
    // whole sheet is about to, and last what is there: a run stopped between leaves rows that are
    // painted again, never a false record.
    const kept = new Map([...prior.texels].filter(([k, hash]) => texels.get(k) === hash));
    if (prior.size && (!fits || kept.size < prior.texels.size))
      await writeTogether([
        ownersFile(out, { ...prior, size: fits ? prior.size : RESIZING, texels: kept }),
      ]);
    await writeTogether([...sheetFiles(out, pngs), ownersFile(out, { size, rows, texels, users })]);
    const old = outdated(users, raises);
    if (old.length)
      console.error(
        `note: a material changed that ${old.join(', ')} in ${out} show${old.length > 1 ? '' : 's'} too: their GLBs hold the colours that went with the old one. fix: build them again`,
      );
    return undefined;
  };

  return {
    async bind(dir, lods) {
      const painted = raisedSheet(sheetFor(lods, recipe));
      const ids = materialsOf(lods);
      const own = async (): Promise<Pngs> =>
        (await encodeSheet(painted, ids.map(stripRow), { store, say })).pngs();
      if (args.sheet === 'embed') {
        provideSheetPngs(painted, await own());
        return { binding: painted, files: [] };
      }
      await outDir(out);
      const why = await withOutLock(out, () => share(lods[0]?.name ?? dir, ids, painted));
      if (why === undefined)
        return { binding: { external: true, prefix: `../${SHEET_PREFIX}` }, files: [] };
      console.error(
        `${lods[0]?.name ?? dir}: ${why}; its sheet is written beside its GLBs (${join(dir, `${SHEET_PREFIX}_*.png`)})`,
      );
      return {
        binding: { external: true },
        files: sheetFiles(dir, await own()),
      };
    },
  };
}
