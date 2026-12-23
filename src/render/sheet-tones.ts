// The trim sheet as the contact sheet reads it, per pixel (D452): `albedoAt` samples the albedo
// mip the triangle's footprint picks, bilinearly, at the pixel's own UV, with the sample clamped
// inside the strip row (or cell) the UV is in, so a 1/64 strip row never bleeds into its
// neighbour. When that mip is too coarse to hold two texel rows of the strip, the sample is the
// row's (or cell's) MEAN linear albedo instead: exact, noise-free, independent of U (strips tile
// along U) and what the texture converges to at a distance. Means and mips are alpha-weighted, so
// a cutout strip or leaf cell gives the colour of its visible texels. A cutout card takes both its
// silhouette and its colour from finer texels instead (sheet-cutouts.ts, D300).

import type { CompiledAsset } from '../core/index.ts';
import {
  DEFAULT_SHEET,
  liveSheet,
  type PaintedSheet,
  paintedRegions,
  REGIONS,
  regionAt,
  SHEET_CELLS,
  STRIP_H,
  STRIP_ROWS,
  sheetFor,
} from '../material/index.ts';
import { ALPHA_CUT } from './alpha-mips.ts';
import type { Mip } from './mips.ts';
import { type Cutouts, cutFrom } from './sheet-cutouts.ts';
import { SRGB, sheetMips } from './sheet-mips.ts';
import { regionTall, sample } from './texture.ts';

export interface SheetTones {
  /** Edge of the sheet in texels. */
  readonly size: number;
  /** Mean linear RGB per region of the sheet (`regionAt`), 3 floats each. */
  readonly means: Float32Array;
  /** Linear albedo (alpha-weighted, coverage-keeping) mip chain of the sheet. */
  readonly albedo: readonly Mip[];
  /** What cutout cards are cut from; absent when the pictured assets have none. */
  readonly cards?: Cutouts;
}

/** Alpha-weighted mean linear colour of region `r` into out[3r…3r+2]; white when empty. */
function mean(texels: Uint8Array, size: number, r: number, out: Float32Array): void {
  const cell = r - STRIP_ROWS;
  const [cx, cy] = [cell % SHEET_CELLS, Math.floor(cell / SHEET_CELLS)];
  const v0 = cell < 0 ? r * STRIP_H : STRIP_ROWS * STRIP_H + cy / SHEET_CELLS;
  // Texel bounds are floored fractions of the sheet, so a small hand-built sheet works too.
  const at = (f: number): number => Math.min(size, Math.floor(f * size + 1e-6));
  const [x0, x1] = cell < 0 ? [0, size] : [at(cx / SHEET_CELLS), at((cx + 1) / SHEET_CELLS)];
  const y1 = at(v0 + (cell < 0 ? STRIP_H : 1 / SHEET_CELLS));
  let red = 0;
  let green = 0;
  let blue = 0;
  let w = 0;
  for (let y = at(v0); y < y1; y++)
    for (let i = (y * size + x0) * 4; i < (y * size + x1) * 4; i += 4) {
      const a = texels[i + 3] ?? 0;
      red += (SRGB[texels[i] ?? 0] ?? 0) * a;
      green += (SRGB[texels[i + 1] ?? 0] ?? 0) * a;
      blue += (SRGB[texels[i + 2] ?? 0] ?? 0) * a;
      w += a;
    }
  out[r * 3] = w > 0 ? red / w : 1;
  out[r * 3 + 1] = w > 0 ? green / w : 1;
  out[r * 3 + 2] = w > 0 ? blue / w : 1;
}

const ALL = Array.from({ length: REGIONS }, (_, r) => r);
const cache = new WeakMap<
  PaintedSheet,
  { readonly means: Float32Array; readonly done: Set<number> }
>();

/** What the contact sheet reads of `sheet`, at least where `regions` lie (default: all of it). */
export function sheetTones(
  sheet: PaintedSheet,
  regions: readonly number[] = ALL,
  cards?: Cutouts,
): SheetTones {
  const { size } = sheet;
  const texels = paintedRegions(sheet, regions).albedo;
  const mine = cache.get(sheet) ?? { means: new Float32Array(REGIONS * 3), done: new Set() };
  cache.set(sheet, mine);
  for (const r of regions) {
    if (mine.done.has(r)) continue;
    mean(texels, size, r, mine.means);
    mine.done.add(r);
  }
  const albedo = sheetMips(sheet, 'albedo', regions);
  return { size, means: mine.means, albedo, ...(cards ? { cards } : {}) };
}

/** Mean linear albedo of the strip row or cell holding (u, v) into out[0..2]: U wraps, V clamps. */
export function toneAt(t: SheetTones, u: number, v: number, out: Float32Array): void {
  const o = regionAt(u, v) * 3;
  out[0] = t.means[o] ?? 1;
  out[1] = t.means[o + 1] ?? 1;
  out[2] = t.means[o + 2] ?? 1;
}

const TAP = new Float32Array(4);

/**
 * Linear albedo at (u, v) from mip `level` into out[0..2]: bilinear, clamped half a texel inside
 * the strip row (U wraps) or the cell (U wraps to the sheet, then clamps to the cell) holding
 * (u, v); the row's or cell's mean when that mip has fewer than two texel rows of it.
 */
export function albedoAt(
  t: SheetTones,
  level: number,
  u: number,
  v: number,
  out: Float32Array,
): void {
  const L = Math.max(0, Math.min(t.albedo.length - 1, level));
  const s = t.albedo[L]?.size ?? t.size;
  if (regionTall(v) * s < 2) {
    toneAt(t, u, v, out);
    return;
  }
  // `sample` keeps the tap inside the strip row or cell holding (u, v).
  sample(t.albedo, L, u, v, TAP);
  out[0] = TAP[0] ?? 1;
  out[1] = TAP[1] ?? 1;
  out[2] = TAP[2] ?? 1;
}

const LEAF = new Float32Array(4);

/**
 * Linear albedo of a cutout card at (u, v) from mip `level` of its own texels into out[0..2]; false
 * where the card is cut away, by the hero's test.
 */
export function cardAt(
  c: Cutouts,
  level: number,
  u: number,
  v: number,
  out: Float32Array,
): boolean {
  sample(c.albedo, level, u, v, LEAF);
  if ((LEAF[3] ?? 1) < ALPHA_CUT) return false;
  out[0] = LEAF[0] ?? 1;
  out[1] = LEAF[1] ?? 1;
  out[2] = LEAF[2] ?? 1;
  return true;
}

const PREVIEW = { ...DEFAULT_SHEET, size: 512 } as const;
/** The hero's sheet, which cutout cards are cut from in every picture. */
const HERO = { ...DEFAULT_SHEET, size: 2048 } as const;
const preview = liveSheet(PREVIEW);
/** Painted when a cutout card is first drawn from the preview of every material. */
const hero = liveSheet(HERO);

/**
 * The default trim sheet at the contact sheet's resolution: 512² (8 px strip rows) paints in
 * about 0.2 s against 2 s at the hero's 2048², and a mean does not need the texels. Pass the
 * compiled asset (and its far LOD): the sheet then holds that asset's own materials (D299).
 * Without one it holds every defined material, repainted when the set moved. The CLI passes
 * this sheet to every `sheet.png` and `thumb.png` it writes, so `shot`, `review` and `critique`
 * agree byte for byte.
 */
export const previewSheet = (assets?: CompiledAsset | readonly CompiledAsset[]): PaintedSheet =>
  assets
    ? cutFrom(sheetFor(assets, PREVIEW), () => sheetFor(assets, HERO))
    : cutFrom(preview.current().sheet, () => hero.current().sheet);
