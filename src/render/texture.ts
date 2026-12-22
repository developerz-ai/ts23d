// The trim sheet as the renderers sample it: albedo (linear, alpha), tangent-space normal and ORM,
// each as a box-filtered mip chain, sampled bilinearly inside the strip row or cell that holds the
// UV: U repeats along a strip, V is clamped half a texel inside its row (a cell clamps U too), and
// the level never goes coarser than the one holding two texel rows of it. A 2×2 box never
// straddles a row while the row is 2+ texels tall, so no row ever reads its neighbour (D600: a
// plain bilinear tap at a band's edge, at mip 4 of a 2048² sheet, was half `glass` / `oak`). The
// level is chosen per triangle by the caller (texel ÷ pixel footprint). Albedo mips are
// cutout-safe (alpha-mips.ts): thin strands stay strands instead of eroding away.

import {
  CELL_ROWS,
  type PaintedSheet,
  SHEET_CELLS,
  STRIP_H,
  STRIP_ROWS,
} from '../material/index.ts';
import type { Mip } from './mips.ts';
import { sheetMips } from './sheet-mips.ts';

export interface SheetTextures {
  readonly size: number;
  readonly albedo: readonly Mip[];
  readonly normal: readonly Mip[];
  readonly orm: readonly Mip[];
}

/** `sheet`'s three chains, filled where `regions` (`regionsSampled(asset)`) lie; default all. */
export const sheetTextures = (sheet: PaintedSheet, regions?: readonly number[]): SheetTextures => ({
  size: sheet.size,
  albedo: sheetMips(sheet, 'albedo', regions),
  normal: sheetMips(sheet, 'normal', regions),
  orm: sheetMips(sheet, 'orm', regions),
});

const CELL_V0 = STRIP_ROWS * STRIP_H;

/** Height of the strip row or cell holding V: `v` below the sheet reads its first row. */
export const regionTall = (v: number): number =>
  Math.floor(v / STRIP_H) < STRIP_ROWS ? STRIP_H : 1 / SHEET_CELLS;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * Sample the trim sheet's mip `level` at (u, v) into out[0..3]: bilinear inside the strip row or
 * cell holding (u, v) (above the sheet: the top cell row), at most as coarse as the level that
 * keeps two texel rows of it. U repeats along a strip and clamps inside a cell.
 */
export function sample(
  mips: readonly Mip[],
  level: number,
  u: number,
  v: number,
  out: Float32Array,
): void {
  const row = Math.max(0, Math.floor(v / STRIP_H));
  const strip = row < STRIP_ROWS;
  const tall = strip ? STRIP_H : 1 / SHEET_CELLS;
  let L = Math.max(0, Math.min(mips.length - 1, level));
  let m = mips[L];
  while (L > 0 && m && tall * m.size < 2) m = mips[--L];
  if (!m) return;
  const s = m.size;
  const half = 0.5 / s;
  let v0 = row * STRIP_H;
  let su = u;
  if (!strip) {
    v0 = CELL_V0 + Math.min(CELL_ROWS - 1, Math.floor((v - CELL_V0) * SHEET_CELLS)) / SHEET_CELLS;
    const frac = u - Math.floor(u);
    const u0 = Math.floor(frac * SHEET_CELLS) / SHEET_CELLS;
    su = clamp(frac, u0 + half, u0 + tall - half);
  }
  const x = su * s - 0.5;
  const y = clamp(clamp(v, v0 + half, v0 + tall - half) * s - 0.5, 0, s - 1);
  const xf = Math.floor(x);
  const yf = Math.floor(y);
  const fx = x - xf;
  const fy = y - yf;
  let x0 = xf % s;
  if (x0 < 0) x0 += s;
  const x1 = x0 + 1 === s ? 0 : x0 + 1;
  const y1 = Math.min(s - 1, yf + 1);
  const d = m.data;
  const a = (yf * s + x0) << 2;
  const b = (yf * s + x1) << 2;
  const c = (y1 * s + x0) << 2;
  const e = (y1 * s + x1) << 2;
  const w0 = (1 - fx) * (1 - fy);
  const w1 = fx * (1 - fy);
  const w2 = (1 - fx) * fy;
  const w3 = fx * fy;
  for (let k = 0; k < 4; k++)
    out[k] =
      (d[a + k] ?? 0) * w0 + (d[b + k] ?? 0) * w1 + (d[c + k] ?? 0) * w2 + (d[e + k] ?? 0) * w3;
}
