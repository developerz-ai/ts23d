// The PNGs of a trim sheet, by the shortest way: kept from an earlier run (sheet-store.ts); else its
// project rows over a sheet whose built-in rows are painted already, the one in --out or any kept
// one; else painted whole. The bytes are the same all three ways. What is kept is named by the
// texels that are on it, never by what a file says is on it. Painting goes region by region and
// lets the process breathe in between: a first build writes the images its helpers send meanwhile.

import { setImmediate } from 'node:timers/promises';
import { encodePng } from '../core/index.ts';
import type { SheetMap } from '../export/index.ts';
import {
  decodePng,
  hasShippedBuiltins,
  type PaintedSheet,
  paintedRegions,
  REGIONS,
} from '../material/index.ts';
import type { Pngs, SheetStore } from './sheet-store.ts';
import { baseTexels, layRows, type Maps, PROJECT_ROWS, rowTexels } from './sheet-texels.ts';

export interface EncodedSheet {
  readonly pngs: Pngs;
  /** `rowTexels` of its project rows, and `base`. */
  readonly texels: ReadonlyMap<string, string>;
}

/** Rows of other assets, on the sheet they are on now. */
export interface Theirs {
  /** Row → its texels as recorded; undefined: nobody recorded them. */
  readonly rows: ReadonlyMap<number, string | undefined>;
  /** That sheet, decoded: its caller may write on it. */
  maps(): Promise<Maps>;
}

export interface EncodeOptions {
  readonly store?: SheetStore | undefined;
  readonly theirs?: Theirs | undefined;
  /** Told before the seconds of painting and encoding. */
  readonly say?: (() => void) | undefined;
}

/** The store when it may speak for `sheet`: a built-in row someone replaced is not the library's. */
export const storeFor = (sheet: PaintedSheet, store?: SheetStore): SheetStore | undefined =>
  hasShippedBuiltins(sheet) ? store : undefined;

const decoded = (pngs: Pngs): Maps => ({
  albedo: decodePng(pngs.albedo).data,
  normal: decodePng(pngs.normal).data,
  orm: decodePng(pngs.orm).data,
});

async function painted(sheet: PaintedSheet): Promise<Maps> {
  for (let r = 0; r < REGIONS; r++) {
    paintedRegions(sheet, [r]);
    await setImmediate();
  }
  return sheet;
}

/** Every texel of `sheet` with `rows`, and of `theirs`; `base`: the built-in rows' known hash. */
async function compose(
  sheet: PaintedSheet,
  rows: readonly number[],
  base: string | undefined,
  store: SheetStore | undefined,
  theirs: Theirs | undefined,
): Promise<Maps> {
  const { size } = sheet;
  const mine = paintedRegions(sheet, []);
  const there = await theirs?.maps();
  if (there && base !== undefined && baseTexels(there, size) === base) {
    layRows(there, mine, size, rows);
    return there;
  }
  const near = await store?.near();
  const maps = near ? decoded(near) : await painted(sheet);
  if (near) layRows(maps, mine, size, PROJECT_ROWS);
  if (!there || !theirs) return maps;
  // A sheet is shared by whoever asks for the same materials: write on a copy.
  const own = near
    ? maps
    : { albedo: maps.albedo.slice(), normal: maps.normal.slice(), orm: maps.orm.slice() };
  layRows(own, there, size, [...theirs.rows.keys()]);
  return own;
}

/** The PNGs of `sheet`, whose project rows are `rows`, together with `theirs`. */
export async function encodeSheet(
  sheet: PaintedSheet,
  rows: readonly number[],
  o: EncodeOptions = {},
): Promise<EncodedSheet> {
  const { size } = sheet;
  const store = storeFor(sheet, o.store);
  const base = await store?.base();
  const recorded = [...(o.theirs?.rows ?? [])];
  const wanted = rowTexels(paintedRegions(sheet, []), size, rows);
  for (const [r, texels] of recorded) if (texels !== undefined) wanted.set(String(r), texels);
  const complete = wanted.size === rows.length + recorded.length;
  const hit = base !== undefined && complete ? await store?.find(wanted) : undefined;
  if (base !== undefined && hit) return { pngs: hit, texels: new Map([...wanted, ['base', base]]) };
  o.say?.();
  const maps = await compose(sheet, rows, base, store, o.theirs);
  const encode = async (m: SheetMap): Promise<Uint8Array> => {
    await setImmediate();
    return encodePng(size, size, maps[m]);
  };
  const pngs = {
    albedo: await encode('albedo'),
    normal: await encode('normal'),
    orm: await encode('orm'),
  };
  const shown = rowTexels(maps, size, [...rows, ...recorded.map(([r]) => r)]);
  const under = baseTexels(maps, size);
  await store?.keep(pngs, under, shown);
  return { pngs, texels: new Map([...shown, ['base', under]]) };
}
