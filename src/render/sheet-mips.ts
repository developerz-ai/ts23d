// The trim sheet's maps as float mip chains, built block by block where an asset samples them. A
// 2048² sheet is 270 MB of floats and an asset maps onto a few of its 59 regions, so only the
// blocks holding those are painted, decoded and filtered; the rest of each level stays zero, and
// `sample` (texture.ts) never reads it. A block is the smallest piece the filters treat on its own:
// a 2 × 2 box never straddles a strip row or cell at a level `sample` uses, and the coverage
// rescale (alpha-mips.ts) works in tiles of at least 64 texels of the top level and 4 of any.

import { dmath } from '../core/index.ts';
import {
  CELL_ROWS,
  type PaintedSheet,
  paintedRegions,
  REGIONS,
  SHEET_CELLS,
  type SheetMaps,
  STRIP_H,
  STRIP_ROWS,
} from '../material/index.ts';
import { COVER_TILE } from './alpha-mips.ts';
import { blankChain, type Decode, fillChain, type Mip, type Rect } from './mips.ts';

/** sRGB byte → linear. */
export const SRGB = new Float32Array(256).map((_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : dmath.pow((v + 0.055) / 1.055, 2.4);
});

const DECODE: Readonly<Record<keyof SheetMaps, Decode>> = {
  albedo: (c, v) => (c === 3 ? v / 255 : (SRGB[v] ?? 0)),
  normal: (c, v) => (c === 3 ? 1 : v / 127.5 - 1),
  orm: (_c, v) => v / 255,
};

/** Smallest sheet whose blocks line up with its strips and cells; a smaller one is one block. */
const BLOCKS_FROM = 512;
const ALL = Array.from({ length: REGIONS }, (_, r) => r);

interface Block extends Rect {
  readonly regions: readonly number[];
}

/** The block of a `size`² sheet that holds region `r`. */
function blockOf(r: number, size: number): Block {
  if (size < BLOCKS_FROM || (size & (size - 1)) !== 0)
    return { x0: 0, y0: 0, x1: size, y1: size, regions: ALL };
  if (r < STRIP_ROWS) {
    const px = size * STRIP_H;
    const rows = Math.max(2, COVER_TILE / px);
    const first = Math.floor(r / rows) * rows;
    const regions = Array.from({ length: rows }, (_, k) => first + k);
    return { x0: 0, y0: first * px, x1: size, y1: (first + rows) * px, regions };
  }
  const px = size / SHEET_CELLS;
  const col = Math.floor(((r - STRIP_ROWS) % SHEET_CELLS) / 2) * 2;
  const y0 = STRIP_ROWS * STRIP_H * size;
  const regions = Array.from(
    { length: CELL_ROWS * 2 },
    (_, k) => STRIP_ROWS + Math.floor(k / 2) * SHEET_CELLS + col + (k % 2),
  );
  return { x0: col * px, y0, x1: (col + 2) * px, y1: size, regions };
}

interface Chain {
  readonly mips: readonly Mip[];
  readonly done: Set<number>;
}
const cache = new WeakMap<PaintedSheet, Partial<Record<keyof SheetMaps, Chain>>>();

/** The mip chain of one map of `sheet`, filled at least where `regions` lie (default: all of it). */
export function sheetMips(
  sheet: PaintedSheet,
  map: keyof SheetMaps,
  regions: readonly number[] = ALL,
): readonly Mip[] {
  let chains = cache.get(sheet);
  if (!chains) {
    chains = {};
    cache.set(sheet, chains);
  }
  chains[map] ??= { mips: blankChain(sheet.size), done: new Set() };
  const { mips, done } = chains[map];
  for (const r of regions) {
    if (done.has(r)) continue;
    const block = blockOf(r, sheet.size);
    const src = paintedRegions(sheet, block.regions)[map];
    fillChain(mips, src, DECODE[map], map === 'albedo', block);
    for (const k of block.regions) done.add(k);
  }
  return mips;
}
