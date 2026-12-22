// The drake's two strips: `dragon_hide`, pointed scales lying on each other like shingles with a
// crisp dark seam round each, and `dragon_scutes`, the wide plates of the throat and belly. Both are
// near-white, so the vertex colour carries the crimson and the cream.
//
// Scales modelled in the mesh were 26 cm stamps on a 5.7 cm grid: four vertices across have no edge
// to draw, so they read as soft blobs. A strip draws the seam in its own pixels.
//
// Units: one scale width W. U runs tailward, V round the limb. Each rank of scales stands half a
// width beside the one before, so the pattern does not change under the step (one rank along U, half
// a width along V): charts.ts slides any triangle by whole steps to fit it into the strip.

import { defineMaterial, dmath, tex } from '@developerz.ai/ts23d';

/** Scale widths the strip is high, and half widths (the V steps a triangle can be slid by). */
const HIGH = 2;
export const HALVES = 2 * HIGH;
/** From one rank of scales to the next, in widths. */
export const RANK = 0.56;
/** Metres a scale width counts for on the sheet (its real size is the chart's). */
export const WIDTH = 0.12;
/** From a scale's hidden root to its tip, in widths. */
const LONG = 1.5;
/** Ranks before the strip repeats (an even number). */
const RANKS = 112;

const clamp = (x: number): number => Math.max(0, Math.min(1, x));

/** Half a scale's width at `t` of the way down it: full to the shoulders, then closing to a point. */
const halfAt = (t: number): number => 0.5 * Math.min(1, 1.9 * dmath.pow(1 - t, 0.72));

export interface OnScale {
  /** 0 at the scale's hidden root … 1 at its tip. */
  readonly t: number;
  /** Widths to the nearest seam. */
  readonly edge: number;
  /** Widths off its keel. */
  readonly off: number;
}

/** The scale on top at (x, y), in widths. The scale nearer the head lies on the ones behind it. */
export function scaleAt(x: number, y: number): OnScale {
  // The seam darkens the lower scale too: a hard step from the upper one's edge would saw-tooth.
  let under = 1;
  for (let r = Math.floor((x - LONG) / RANK); r <= Math.floor(x / RANK); r++) {
    const t = (x - r * RANK) / LONG;
    const across = y - (((r % 2) + 2) % 2) / 2;
    const off = Math.abs(across - Math.round(across));
    const half = t < 1 ? halfAt(t) : 0;
    if (t <= 1 && (off < half || t < 0.3))
      return { t, edge: Math.min(under, half - off, (1 - t) * LONG), off };
    under = Math.min(under, Math.max(off - half, (t - 1) * LONG));
  }
  return { t: 0, edge: 0, off: 0.5 };
}

const layer = (name: string, f: (s: OnScale) => number) =>
  tex.fn((xm, ym) => f(scaleAt(xm / WIDTH, ym / WIDTH)), name);

/** 0 in the seam, 1 a tenth of a width in from it: two pixels of the 2K sheet, or it saw-tooths. */
const inside = (s: { edge: number }): number => {
  const e = clamp(s.edge / 0.1);
  return e * e * (3 - 2 * e);
};
const grain = tex.noise({ size: 0.012, octaves: 2, seed: 5 });

export const HIDE = defineMaterial({
  id: 'dragon_hide',
  row: 9,
  scaleMetres: HIGH * WIDTH,
  spanMetres: RANKS * RANK * WIDTH,
  roughness: 0.5,
  graph: tex.material({
    // Each scale rises from under the one before to a free tip, with a low keel down its middle.
    height: layer(
      'scale_height',
      (s) => inside(s) * (0.2 + 0.65 * s.t + 0.15 * clamp(1 - s.off / 0.16)),
    )
      .mul(0.94)
      .add(grain.mul(0.06)),
    depth: 0.011,
    // Shaded where it slides under its neighbour, lit toward the tip, a dark line round it.
    albedo: layer(
      'scale_tone',
      (s) => (0.16 + 0.84 * inside(s)) * (0.5 + 0.5 * clamp((s.t - 0.3) / 0.5)),
    ),
    roughness: layer('scale_polish', (s) => 0.86 - 0.3 * inside(s) * clamp(s.t * 1.4)),
  }),
  description:
    'Pointed dragon scales in overlapping ranks: dark seams, keeled glossy crowns (tinted).',
});

/** Plates on one repeat of the scute strip. */
export const PLATES = 24;

export const SCUTES = defineMaterial({
  id: 'dragon_scutes',
  row: 10,
  scaleMetres: 0.3,
  spanMetres: PLATES * 0.16,
  roughness: 0.5,
  graph: tex.material({
    height: tex.fn((xm) => {
      const f = xm / 0.16 - Math.floor(xm / 0.16);
      return clamp(f / 0.05) * clamp((1 - f) / 0.03) * (0.55 + 0.45 * f);
    }, 'plate_height'),
    depth: 0.012,
    albedo: tex.fn((xm) => {
      const f = xm / 0.16 - Math.floor(xm / 0.16);
      return 0.35 + 0.65 * clamp(f / 0.09) * clamp((1 - f) / 0.04) * (0.8 + 0.2 * f);
    }, 'plate_tone'),
    roughness: 0.48,
  }),
  description: 'Belly scutes: broad plates across the body, each overlapping the next (tinted).',
});
