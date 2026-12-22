// The car's two sides as built (NARA photo): horizontal boards between the sills and the side
// plate, and over them the outside steel frame drawn as segments, which the framing is built from
// and the lettering is set round. Each half has a corner post, three posts and a door post; the
// three inner bays carry a pressed brace leaning toward the door, the end bay two flat straps.

import {
  defineMaterial,
  dmath,
  type Lod,
  type Mesh,
  merge,
  tiled,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Boards up a side, and the height of one: nominal 6 in stock, 5¼ in to the weather. */
export const BOARD_ROWS = 19;

/** Car boards: a sound film of paint over tongue-and-groove, long boards. No strip `grime`: it
 *  pools at the foot of every band, a dark board in four all the way up the car. */
export const CAR_BOARDS = defineMaterial({
  id: 'boxcar_boards',
  kind: 'planks',
  scaleMetres: 0.552,
  roughness: 0.84,
  albedo: '#ededed',
  albedo2: '#7d6a58',
  params: {
    width: 0.138,
    length: 4,
    gap: 0.007,
    paint: 1,
    paintRough: 0.64,
    chips: 0.02,
    knots: 0.2,
    grain: 0.7,
    film: 0.0006,
    cavity: 0.8,
    cavityRadius: 0.006,
  },
  description: 'Freight-car sheathing (vertex colour = paint): tongue-and-groove, sound film.',
});

export interface SideSpan {
  /** Half the body's length; |y| of the boards' face; foot and top of the boards. */
  readonly half: number;
  readonly y: number;
  readonly z0: number;
  readonly z1: number;
}

/**
 * A panel of boards: `u` along them, `v` across, `n` of them. Near, a row of quads per board, so
 * each can carry its own tone, read from one of the strip's two middle boards (the first and last
 * ten texel rows of every strip are a smear that keeps neighbours from bleeding in) at its own
 * place along it. Farther, four or eight boards to a row.
 */
export function boardPanel(
  origin: Vec3,
  u: Vec3,
  v: Vec3,
  n: number,
  lod: Lod,
  color: Vec3,
  segments: number,
  shift = 0,
): Mesh {
  const wide = dmath.norm(v) / n;
  const per = [1, 4, 8][lod] ?? 1;
  const rows: Mesh[] = [];
  for (let k = 0; k < n; k += per) {
    const m = Math.min(per, n - k);
    rows.push(
      tiled({
        origin: [
          origin[0] + (v[0] * k) / n,
          origin[1] + (v[1] * k) / n,
          origin[2] + (v[2] * k) / n,
        ],
        u,
        v: [(v[0] * m) / n, (v[1] * m) / n, (v[2] * m) / n],
        color,
        strip: CAR_BOARDS,
        segments,
        uOffset: lod === 0 ? (shift + k * 1.37) % 4 : shift,
        vMetres: (lod === 2 ? 8 : 4) * wide,
        vOffset: lod === 0 ? (1 + (k % 2)) * wide : 0,
      }),
    );
  }
  return merge(rows);
}

/** One side's boards (s = +1 / −1), U left to right as seen from outside. */
export function boardedSide(o: SideSpan, s: number, lod: Lod, color: Vec3): Mesh {
  return boardPanel(
    [s < 0 ? -o.half : o.half, s * o.y, o.z0],
    [s < 0 ? 2 * o.half : -2 * o.half, 0, 0],
    [0, 0, o.z1 - o.z0],
    BOARD_ROWS,
    lod,
    color,
    [21, 8, 1][lod] ?? 1,
    s < 0 ? 0.7 : 2.3,
  );
}

/** A straight steel member on a side: |x| and z of its two ends, and half its width across. */
export interface Member {
  readonly a: readonly [number, number];
  readonly b: readonly [number, number];
  readonly half: number;
}

export interface Frame {
  /** Posts: corner first, door post last (its centre). */
  readonly posts: readonly Member[];
  /** Pressed diagonal braces, foot at the outer post, head at the inner one. */
  readonly braces: readonly Member[];
  /** Flat straps across the end bay: corner to the first post's head, and to its foot. */
  readonly straps: readonly Member[];
}

/** The frame of one half of a side: `half` body length, `door` half opening, z from sill to plate. */
export function frameOf(half: number, door: number, z0: number, z1: number): Frame {
  const bay = (half - door - 0.08) / 4;
  const x = [0, 1, 2, 3].map((i) => half - i * bay);
  const post = 0.045;
  const [corner = half, first = half - bay] = x;
  const heads = [...x.slice(1), door + 0.055];
  return {
    posts: [
      ...x.map((p): Member => ({ a: [p, z0], b: [p, z1], half: post })),
      { a: [door + 0.055, z0], b: [door + 0.055, z1], half: post },
    ],
    braces: heads.slice(1).map(
      (head, i): Member => ({
        a: [(x[i + 1] ?? 0) - post, z0 + 0.22],
        b: [head + post, z1 - 0.12],
        half: 0.0375,
      }),
    ),
    straps: [
      { a: [corner - post, z1 - 0.8], b: [first + post, z1 - 0.2], half: 0.045 },
      { a: [corner - post, z0 + 1.1], b: [first + post, z0 + 0.24], half: 0.045 },
    ],
  };
}

/** The |x| a member covers somewhere between heights `z0` and `z1`, or null when it is clear. */
export function covers(m: Member, z0: number, z1: number): readonly [number, number] | null {
  const [[xa, za], [xb, zb]] = [m.a, m.b];
  const rise = zb - za;
  // Half width measured along X: a leaning member is wider across than along its normal.
  const run = Math.sqrt((xb - xa) * (xb - xa) + rise * rise);
  const wide = (m.half * run) / Math.abs(rise);
  const at = (z: number): number => xa + ((xb - xa) * (z - za)) / rise;
  const [lo, hi] = [Math.max(z0, Math.min(za, zb)), Math.min(z1, Math.max(za, zb))];
  if (lo >= hi) return null;
  const [p, q] = [at(lo), at(hi)];
  return [Math.min(p, q) - wide, Math.max(p, q) + wide];
}
