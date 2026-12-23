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
import type { Pngs } from './sheet-file.ts';
import type { SheetStore } from './sheet-store.ts';
import { baseTexels, layRows, type Maps, PROJECT_ROWS, rowTexels } from './sheet-texels.ts';

export interface EncodedSheet {
  /** Encoded when asked for, unless that is done: seconds, for a caller that may not need them. */
  pngs(): Promise<Pngs>;
  /** `rowTexels` of its project rows, and `base`. */
  readonly texels: ReadonlyMap<string, string>;
}

/** Rows of other assets, on the sheet they are on now. */
export interface Theirs {
  readonly rows: readonly number[];
  /** What was recorded of that sheet when it was written: `rowTexels` of all its rows, and `base`. */
  readonly recorded: ReadonlyMap<string, string>;
  /** Its files as they are. */
  files(): Promise<Pngs>;
  /** Decoded: the caller may write on them. */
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
  theirs: { readonly rows: readonly number[]; readonly maps: Maps } | undefined,
): Promise<Maps> {
  const { size } = sheet;
  const mine = paintedRegions(sheet, []);
  const there = theirs?.maps;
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
  layRows(own, there, size, theirs.rows);
  return own;
}

/** The texels that `theirs` rows have. The record is believed only while the files are the very ones
 *  that were kept with it: over a sheet somebody drew on since, it would bring back the old rows. */
async function shownRows(theirs: Theirs, size: number, store: SheetStore | undefined) {
  const recorded = new Map(theirs.recorded);
  recorded.delete('base');
  if (await store?.holds(recorded, await theirs.files())) return { texels: recorded };
  const maps = await theirs.maps();
  return { texels: rowTexels(maps, size, theirs.rows), maps };
}

/** The sheet whose project rows are `rows`, together with `theirs`. */
export async function encodeSheet(
  sheet: PaintedSheet,
  rows: readonly number[],
  o: EncodeOptions = {},
): Promise<EncodedSheet> {
  const { size } = sheet;
  const { theirs } = o;
  const store = storeFor(sheet, o.store);
  const base = await store?.base();
  const there = theirs && (await shownRows(theirs, size, store));
  if (base !== undefined) {
    const wanted = rowTexels(paintedRegions(sheet, []), size, rows);
    for (const r of theirs?.rows ?? []) wanted.set(`${r}`, there?.texels.get(`${r}`) ?? '');
    const hit = await store?.find(wanted);
    if (hit) return { pngs: async () => hit, texels: new Map([...wanted, ['base', base]]) };
  }
  o.say?.();
  const under = theirs && { rows: theirs.rows, maps: there?.maps ?? (await theirs.maps()) };
  const maps = await compose(sheet, rows, base, store, under);
  const shown = rowTexels(maps, size, [...rows, ...(theirs?.rows ?? [])]);
  const texels = new Map([...shown, ['base', baseTexels(maps, size)] as const]);
  const encode = async (m: SheetMap): Promise<Uint8Array> => {
    await setImmediate();
    return encodePng(size, size, maps[m]);
  };
  const pngs = async (): Promise<Pngs> => ({
    albedo: await encode('albedo'),
    normal: await encode('normal'),
    orm: await encode('orm'),
  });
  if (!store) return { pngs, texels };
  const kept = await pngs();
  await store.keep(kept, texels.get('base') ?? '', shown);
  return { pngs: async () => kept, texels };
}
