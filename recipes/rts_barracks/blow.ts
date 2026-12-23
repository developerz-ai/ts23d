// The one blow that wrecked a damaged hall: powder stored in its rear right quarter went up. It threw the
// −Y wall out over the yard, took the roof above with it and knocked the cap off the tower beside it.
// Everything broken reads its place from here: how high each column still stands, where the roof is open
// and which way the stones flew.

import { dmath, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { EAVES, FUNNEL, HALF_X, HALF_Y, PLINTH, WALL_T } from './plan.ts';

/** Width of a column of the −Y wall. */
const COLUMN = (HALF_X * 2 - WALL_T) / FUNNEL.complete.length;
/** Middle of the breach along the wall. */
export const BREACH_X = HALF_X - WALL_T / 2 - 5.4 * COLUMN;

/** Where the wall gave way, and the way it flew: out over the yard, a little toward the gate. */
export const BLAST = {
  /** The foot of the breach on the ground outside the plinth. */
  foot: [BREACH_X + 0.3, -(HALF_Y + 0.95)] as Vec2,
  /** Direction of flight in plan, radians, and half the opening of the fan. */
  way: -Math.PI / 2 + 0.3,
  open: 0.95,
  /** What fell back: the heap inside, under the open roof. */
  inside: [BREACH_X - 0.1, -HALF_Y + 2.1] as Vec2,
} as const;

/** Uneven by the board: a repeatable −1…1 for the k-th board or course. */
const ragged = (k: number): number => {
  const s = dmath.sin(k * 12.9898 + 4.1) * 43758.5453;
  return 2 * (s - Math.floor(s)) - 1;
};

/** How far down the slope from the ridge the roof held (m): the strip its ridge beam and rafters carry. */
export const RIDGE_STRIP = 0.8;

/**
 * The open stretch of the −Y slope at `v` metres down it (of `vl`), as metres along the ridge from the
 * rear verge `u0` (world x): widest at the eaves over the breach, closing toward the ridge, its edge
 * stepping from course to course. Null where the roof still lies.
 */
export function roofGap(v: number, vl: number, u0: number): Vec2 | null {
  if (v < RIDGE_STRIP) return null;
  const t = v / vl;
  const k = Math.floor(v / 0.42 + 1e-6);
  const half = 1.15 + 1.55 * t;
  const mid = BREACH_X - 0.35 + 0.35 * t - u0;
  return [mid - half - 0.42 * ragged(k), mid + half + 0.42 * ragged(k + 40)];
}

/** Mortar, chips and broken stone, banked against the plinth below the breach and spilling out from it. */
export const BANKS = [
  { at: [BREACH_X + 0.25, -(HALF_Y + 0.72)], r: [2.9, 1.25], h: 1.05 },
  { at: [BREACH_X + 1.7, -(HALF_Y + 1.05)], r: [2.1, 0.9], h: 0.42 },
] as const;

/**
 * Where a damaged hall smokes, the thickest first: off the heap inside, out through the breach and along
 * the edges of the open roof. An unroofed site has the first four.
 */
export const SMOKE: readonly Vec3[] = [
  [BLAST.inside[0], BLAST.inside[1], PLINTH + 0.6],
  [BREACH_X + 1.6, -HALF_Y, PLINTH + 1.6],
  [BREACH_X - 1.8, -HALF_Y, PLINTH + 1.8],
  [BLAST.foot[0], BLAST.foot[1], 0.8],
  [BREACH_X + 2.2, -HALF_Y + 0.6, EAVES],
  [BREACH_X - 2.2, -HALF_Y + 0.6, EAVES],
  [BREACH_X - 0.3, -1.4, EAVES + 2.2],
];
