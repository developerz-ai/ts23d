// Oak for a thing read at arm's length. One sheet row is 24 painted texels high: a whole board in one row
// is a blur (12 mm a texel). Here the face of a board runs over four rows and its end over two, 1.4 mm a
// texel: rings, pores and flecks at the size they have. Near white: the vertex colour is the wood.

import { dmath } from '@developerz.ai/ts23d';
import { many } from '../_lib/surface/board.ts';
import { hash, smooth, Tile } from '../_lib/surface/noise.ts';

/** Metres of board one row covers across the grain. */
export const BAND = 0.034;
const ROWS = 4;
/** The painted face: one flat-sawn plank, a little longer than the block. */
export const SPAN = 1.05;
const WIDE = BAND * ROWS;
const tile = new Tile(SPAN, WIDE);

const RAMP = [
  [0, '#5d4f40'],
  [0.45, '#b7a68f'],
  [1, '#fffaf0'],
] as const;
const STAINS = ['#6a4a2c', '#241a12'] as const;

/** One ring of growth, 0..1 across it: pale early wood darkening into late wood, then a sharp stop. */
const ring = (at: number, seed: number): number => {
  const f = at - Math.floor(at);
  return f * f * (1 - smooth(0.86, 1, f)) * (0.55 + 0.45 * hash(Math.floor(at), 3, seed));
};

/** Where the oil can stood on the plank, metres along and across it, and the radius of its foot. Of the
 *  three boards cut from the plank only the middle one has this place on it (stand.ts `CUT_FROM`). */
export const CAN = { x: 0.9, y: 0.0275, r: 0.0205 } as const;

/** The oil ring the can left, 0..1: sharp outside, soaked in towards the middle, broken where the foot
 *  stood off the wood. */
export function oilRing(x: number, y: number): number {
  const [dx, dy] = [x - CAN.x, y - CAN.y];
  const d = dmath.hypot(dx, dy);
  if (d > CAN.r + 0.002) return 0;
  const line = smooth(CAN.r - 0.0065, CAN.r - 0.0015, d) * (1 - smooth(CAN.r, CAN.r + 0.0012, d));
  const a = dmath.atan2(dy, dx);
  const wet = 0.72 + 0.28 * dmath.sin(a + 0.6) - 0.3 * smooth(0.8, 1, dmath.cos(a - 2.1));
  return line * wet + 0.1 * (1 - smooth(CAN.r - 0.004, CAN.r, d));
}

export const OAK_FACE = many(ROWS, {
  id: 'bench_oak',
  row: 0,
  span: SPAN,
  band: BAND,
  depth: 0.0005,
  ramp: RAMP,
  stains: STAINS,
  description:
    'Flat-sawn oiled oak at bench scale: rings, pores, flecks (vertex colour = the wood)',
  at: (x, y) => {
    // Sawn past the heart: long arches down the middle, straight lines towards the edges.
    const off = (y - WIDE * 0.42) / WIDE + 0.05 * tile.fbm(x, y, 0.5, WIDE, 3, 2);
    const arch = 17 * Math.sqrt(off * off + 0.01) + 2.6 * tile.fbm(x, y, 0.52, WIDE, 5, 2);
    const wobble = 0.18 * tile.fbm(x, y, 0.12, 0.02, 7, 2);
    // Fibres: the fine streaks every sawn face has.
    const fibre = tile.fbm(x, y, 0.13, 0.0028, 11, 1);
    const late = ring(arch + wobble + 40, 9);
    // Open pores: hair-thin dark dashes along the grain, crowded into the early wood.
    const pore = tile.stamps(x, y, 0.03, 0.0034, 13, (dx, dy, r) => {
      const u = dx / (0.005 + 0.011 * r[1]);
      if (r[0] > 0.6 || Math.abs(u) > 1) return 0;
      return (1 - smooth(0.0002, 0.0011, Math.abs(dy))) * (1 - u * u) * (0.4 + 0.6 * r[2]);
    });
    // Rays cut across: small bright flecks.
    const fleck = tile.stamps(x, y, 0.05, 0.017, 17, (dx, dy, r) => {
      if (r[0] > 0.4) return 0;
      const d = dmath.hypot(dx / (0.004 + 0.005 * r[1]), dy / 0.0022);
      return 1 - smooth(0.5, 1, d);
    });
    const cloud = tile.fbm(x, y, 0.35, 0.07, 19, 2);
    const oil = oilRing(x, y);
    return {
      h: 0.8 - 0.25 * late - 0.6 * pore,
      tone: 0.84 + 0.1 * cloud + 0.1 * fibre - 0.62 * late + 0.1 * fleck - 0.1 * pore - 0.3 * oil,
      a: Math.max(0.45 * late, 0.5 * oil),
      b: Math.max(0.28 * pore, 0.6 * oil),
      rough: 0.55 + 0.05 * cloud + 0.2 * pore - 0.08 * fleck,
    };
  },
});

/** Metres of the block's end the picture covers across it, and where its three boards meet. */
const END_SPAN = 0.54;
const end = new Tile(END_SPAN, BAND * 2);

/** The end of the block, `joints` metres from its front edge: each board's own rings and checks. */
export const oakEnd = (joints: readonly number[]): ReturnType<typeof many> =>
  many(2, {
    id: 'bench_oak_end',
    row: 4,
    span: END_SPAN,
    band: BAND,
    depth: 0.0006,
    ramp: RAMP,
    stains: STAINS,
    description: 'The sawn end of the bench boards: rings in arcs, rays, drying checks',
    at: (x, y) => {
      const i = Math.max(
        0,
        joints.findIndex((_, k) => x < (joints[k + 1] ?? 9)),
      );
      const [from, to] = [joints[i] ?? 0, joints[i + 1] ?? END_SPAN];
      // The heart of the tree lay below each board, no two alike.
      const cx = from + (to - from) * (0.3 + 0.45 * hash(i, 1, 23));
      const cy = -0.018 - 0.03 * hash(i, 2, 23);
      const [dx, dy] = [x - cx, y - cy];
      const r = dmath.hypot(dx, dy);
      const a = dmath.atan2(dx, dy);
      const late = ring(r / 0.0062 + 0.3 * end.fbm(x, y, 0.05, 0.034, 27, 2) + 9, 29 + i);
      // Rays and drying checks point at the heart.
      const ray = smooth(0.78, 1, hash(Math.floor(a * 90), i, 31)) * 0.5;
      const cell = Math.floor(a * 7);
      const crack =
        hash(cell, i, 37) < 0.34
          ? (1 - smooth(0.0004, 0.0016, Math.abs(a - (cell + 0.5) / 7) * r)) *
            smooth(0.012, 0.03, r) *
            (1 - smooth(0.05, 0.075, r))
          : 0;
      const pore = end.fbm(x, y, 0.0022, 0.0034, 41);
      const edge = 1 - smooth(0.0006, 0.002, Math.min(x - from, to - x));
      return {
        h: 0.8 - 0.2 * late - 0.7 * crack - 0.4 * edge,
        // End grain drinks the oil: darker than the face.
        tone: 0.62 + 0.08 * pore - 0.42 * late + 0.12 * ray,
        a: 0.35 + 0.3 * late,
        b: Math.max(0.85 * crack, 0.7 * edge),
        rough: 0.72 + 0.1 * crack,
      };
    },
  });
