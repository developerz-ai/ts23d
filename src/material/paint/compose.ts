// Finish a region canvas (AO, normal, ORM, albedo) and blit it into the sheet. A strip fills its row
// to both edges: UVs map the whole row, so a gutter inside it would show as a smeared band on every
// tiled face, and would keep nothing out (a sample at the band's edge reads half the next row with
// or without one; rows are powers of two tall and aligned, so box-filtered mips keep them apart down
// to one texel a row, level 6 of a 4096² sheet).
// A cell's outermost `pad` texels are replicated instead: foliage and signs end inside it.

import type { Canvas } from './canvas.ts';
import { sobelNormals } from './normal.ts';
import { cavityOcclusion, packAlbedo, packOrm } from './orm.ts';
import type { PaintedSheet } from './types.ts';

/** A map of a `size`² sheet with the same RGBA8 `texel` everywhere. */
export function flatMap(size: number, texel: readonly number[]): Uint8Array {
  const a = new Uint8Array(size * size * 4);
  a.set(texel);
  // Double what is there until it fills the map.
  for (let n = 4; n < a.length; n *= 2) a.copyWithin(n, 0, n);
  return a;
}

/** An empty sheet: white albedo (vertex colour reads true), flat normal, AO 1, rough 0.8. */
export function blankSheet(size: number): PaintedSheet {
  return {
    size,
    albedo: flatMap(size, [255, 255, 255, 255]),
    normal: flatMap(size, [128, 128, 255, 255]),
    orm: flatMap(size, [255, 204, 0, 255]),
  };
}

/** Blit `c` at (x0, y0). `pad`: how many of its outer texels, all round, repeat the one inside. */
export function composeRegion(
  sheet: PaintedSheet,
  c: Canvas,
  x0: number,
  y0: number,
  pad = 0,
): void {
  const ao = cavityOcclusion(c);
  const maps = [
    [sheet.albedo, packAlbedo(c, ao)],
    [sheet.normal, c.normalRgba ?? sobelNormals(c)],
    [sheet.orm, packOrm(c, ao)],
  ] as const;
  for (let y = 0; y < c.h; y++) {
    const sy = Math.min(c.h - 1 - pad, Math.max(pad, y));
    const dst = ((y0 + y) * sheet.size + x0) * 4;
    const src = sy * c.w;
    const l = (src + pad) * 4;
    const r = (src + c.w - 1 - pad) * 4;
    for (const [to, from] of maps) {
      to.set(from.subarray(l, r + 4), dst + pad * 4);
      for (let x = 0; x < pad; x++) {
        to.set(from.subarray(l, l + 4), dst + x * 4);
        to.set(from.subarray(r, r + 4), dst + (c.w - 1 - x) * 4);
      }
    }
  }
}
