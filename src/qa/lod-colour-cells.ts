// Two pictures of one frame, compared cell by cell: what a cell averages does not count as a change of
// colour, only how all cells go together does (lod-colour.ts, lod-colour-parts.ts).

import { dmath, type Vec3 } from '../core/index.ts';
import { hexOf, type Lab, labOfLinear } from './coherence-colour.ts';
import type { Frame, Picture } from './lod-colour-raster.ts';

/** Side of a cell, pixels. */
export const CELL = 8;

/** Two colours of one place, linear RGB written as sRGB hex. */
export interface ColourPair {
  readonly near: string;
  readonly far: string;
}

/** A cell where both LODs are: summed linear colours, and how many pixels. */
export interface Cell {
  readonly x: number;
  readonly y: number;
  readonly near: Vec3;
  readonly far: Vec3;
  readonly n: number;
  /** From LOD0's colour to the far one's. */
  readonly way: Lab;
}

const mean = (cells: readonly Cell[], of: 'near' | 'far'): Vec3 => {
  const n = cells.reduce((s, c) => s + c.n, 0) || 1;
  const at = (k: 0 | 1 | 2): number => cells.reduce((s, c) => s + c[of][k] * c.n, 0) / n;
  return [at(0), at(1), at(2)];
};
export const pairOf = (cells: readonly Cell[]): ColourPair => ({
  near: hexOf(mean(cells, 'near')),
  far: hexOf(mean(cells, 'far')),
});

/** The cells of the pixels that both LODs cover, or of those among them that `shown` picks. */
export function cellsOf(
  near: Picture,
  far: Picture,
  { width, height }: Frame,
  least: number,
  shown: (k: number) => boolean = () => true,
): Cell[] {
  const out: Cell[] = [];
  for (let y = 0; y < height; y += CELL)
    for (let x = 0; x < width; x += CELL) {
      const [a, b] = [new Float64Array(3), new Float64Array(3)];
      let n = 0;
      for (let v = y; v < Math.min(height, y + CELL); v++)
        for (let k = v * width + x; k < v * width + Math.min(width, x + CELL); k++) {
          if ((near.part[k] ?? -1) < 0 || (far.part[k] ?? -1) < 0 || !shown(k)) continue;
          n++;
          for (let q = 0; q < 3; q++) {
            a[q] = (a[q] ?? 0) + (near.rgb[k * 3 + q] ?? 0);
            b[q] = (b[q] ?? 0) + (far.rgb[k * 3 + q] ?? 0);
          }
        }
      if (n < least) continue;
      const [p, q] = [a, b].map((s): Vec3 => [(s[0] ?? 0) / n, (s[1] ?? 0) / n, (s[2] ?? 0) / n]);
      if (!p || !q) continue;
      const [l, m] = [labOfLinear(p), labOfLinear(q)];
      out.push({ x, y, near: p, far: q, n, way: [m[0] - l[0], m[1] - l[1], m[2] - l[2]] });
    }
  return out;
}

/** The way all cells go together, and how much of the going it is: its length times its share. */
export function common(cells: readonly Cell[]): { apart: number; way: Lab } {
  const n = cells.reduce((s, c) => s + c.n, 0) || 1;
  const at = (k: 0 | 1 | 2): number => cells.reduce((s, c) => s + c.way[k] * c.n, 0) / n;
  const way: Lab = [at(0), at(1), at(2)];
  const long = dmath.hypot(...way);
  const all = cells.reduce((s, c) => s + dmath.hypot(...c.way) * c.n, 0) / n;
  return { apart: all > 0 ? (long * long) / all : 0, way };
}
