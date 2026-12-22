// Leaves painted on a strip, colour and alpha (use on `surface: 'cutout'` parts): a strip row holds
// several cells end to end along U, each one leaf or half a frond lying along U. `cellPainter` paints
// them, `cellUv` maps (cell, along, across) onto the sheet. Colour runs on past the cut edge, so
// filtering never pulls in a halo.

import {
  type CustomStripId,
  dmath,
  type MaterialPainter,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

const PAD = 1 / 8;
export const clamp = (v: number): number => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** One texel of a cell: linear colour, signed distance to the cut edge (cell heights, + inside),
 *  relief 0..1 and roughness. */
interface Texel {
  readonly color: Vec3;
  readonly inside: number;
  readonly relief: number;
  readonly rough: number;
}
interface Noise {
  readonly fine: number;
  readonly broad: number;
  /** A fixed number in 0..1 per cell, by salt. */
  readonly cell: (salt: number) => number;
}
/** `along` 0..1 root to tip, `across` 0..1 up the strip. */
export type CellPaint = (along: number, across: number, n: Noise, cell: number) => Texel;

/** Lay `cells` cells end to end along U, each painted by `paint`. */
export function cellPainter(cells: number, paint: CellPaint): MaterialPainter {
  return (s, kit) => {
    const rgba = new Uint8Array(s.w * s.h * 4);
    const rows = s.h * (1 - 2 * PAD);
    kit.each((i, xm, ym) => {
      const x = (xm / s.metresU) * cells;
      const cell = Math.min(cells - 1, Math.floor(x));
      const across = clamp((ym / s.metresV - PAD) / (1 - 2 * PAD));
      const t = paint(
        x - cell,
        across,
        {
          fine: kit.noise(xm, ym, s.metresU / cells / 60, s.metresV / 14, 1, 2),
          broad: kit.noise(xm, ym, s.metresU / cells / 4, s.metresV / 2, 2, 2),
          cell: (salt) => kit.hash(cell, salt),
        },
        cell,
      );
      const a = clamp(t.inside * rows + 0.5);
      for (let k = 0; k < 3; k++)
        rgba[i * 4 + k] = Math.round(255 * dmath.pow(clamp(t.color[k] ?? 0), 1 / 2.2));
      rgba[i * 4 + 3] = Math.round(255 * a);
      s.height[i] = 0.0007 * t.relief;
      s.rough[i] = t.rough;
      s.metal[i] = 0;
    });
    s.rgba = rgba;
  };
}

/** Sheet UV of a point in a cell. */
export function cellUv(
  strip: CustomStripId,
  cells: number,
): (cell: number, along: number, across: number) => readonly [number, number] {
  const r = stripRect(strip);
  const wide = (r.u1 - r.u0) / cells;
  return (cell, along, across) => [
    r.u0 + ((cell % cells) + 0.004 + 0.992 * clamp(along)) * wide,
    r.v0 + (PAD + (1 - 2 * PAD) * (0.01 + 0.98 * clamp(across))) * (r.v1 - r.v0),
  ];
}
