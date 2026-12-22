// Turned profiles of the lamppost and its luminaire, in inches off drawings LP-022 and LUM-005:
// [radius, height, last LOD that keeps the ring]. Numbers only; lamp.ts builds with them.

import type { Vec2 } from '@developerz.ai/ts23d';
import type { Row } from './inches.ts';

/** Top of the cap plate, where the luminaire stands; the tenon above it is inside. */
export const CAP = 108.25;

/** Base: a bead under the plain band the city casts its letters on (left blank here). */
export const BASE: readonly Row[] = [
  [8.97, 0, 2],
  [8.97, 0.3, 0],
  [8.75, 0.42, 1],
  [8.75, 3.15, 2],
  [8.3, 3.3, 1],
];
/** The cove of leaves over it. */
export const COVE: readonly Row[] = [
  [8.3, 3.3, 1],
  [7.2, 4.05, 0],
  [6.35, 5, 1],
  [5.85, 6, 0],
  [5.62, 6.9, 1],
];
export const RING: readonly Row[] = [
  [5.62, 6.9, 1],
  [5.5, 6.95, 2],
  [5.5, 7.75, 1],
  [5.15, 8.15, 0],
  [4.4, 8.45, 1],
  [3.95, 9, 0],
  [3.82, 9.6, 2],
];
export const SHAFT = { r: 3.82, z0: 9.6, z1: 35.7 } as const;
/** Two square rings with the wreath torus between them (LP-022_2, section X-X). */
export const RING_LOW: readonly Row[] = [
  [3.82, 35.7, 1],
  [4.375, 35.75, 1],
  [4.375, 36.15, 1],
];
export const WREATH: readonly Row[] = [
  [4.375, 36.15, 1],
  [4.8, 36.5, 0],
  [4.94, 37.45, 1],
  [4.8, 38.45, 0],
  [4.375, 38.85, 1],
];
export const RING_HIGH: readonly Row[] = [
  [4.375, 38.85, 1],
  [4.375, 39.3, 1],
  [4.05, 39.35, 1],
];
/** Column foot: a leafed cove, a bead ring, the leafed vase and its lip. */
export const COLUMN_FOOT: readonly Row[] = [
  [4.05, 39.35, 1],
  [3.35, 40, 0],
  [2.75, 41, 0],
  [2.4, 42, 1],
];
export const BEAD_LOW: readonly Row[] = [
  [2.4, 42, 1],
  [2.75, 42.15, 0],
  [2.8, 42.5, 1],
  [2.6, 42.85, 0],
  [2.2, 42.95, 1],
];
export const VASE: readonly Row[] = [
  [2.2, 42.95, 1],
  [2.6, 44.1, 0],
  [2.8, 45.4, 1],
  [2.6, 47, 0],
  [2.45, 48.2, 1],
  [2.8, 48.8, 0],
];
export const LIP: readonly Row[] = [
  [2.8, 48.8, 0],
  [2.75, 49.2, 1],
  [1.6, 49.4, 1],
];
export const BEAD_HIGH: readonly Row[] = [
  [1.5, 100.2, 1],
  [2.1, 100.3, 0],
  [2.5, 100.8, 1],
  [2.45, 101.35, 0],
  [1.9, 101.6, 1],
];
export const CAPITAL: readonly Row[] = [
  [1.9, 101.6, 1],
  [2, 104, 0],
  [2.3, 105.7, 0],
  [2.75, 106.6, 1],
  [3.4, 107.25, 1],
];
export const CAP_PLATE: readonly Row[] = [
  [3.4, 107.25, 1],
  [3.2, 107.55, 0],
  [3.5, 107.6, 1],
  [3.5, CAP, 1],
  [2.4, CAP, 1],
];
/** Far post in one run: base, shaft, wreath, column, one flare for capital and lantern foot, and the cup.
 *  The cup is wider than CUP because it has six sides here: the middle of a side, not only a corner,
 *  has to reach the ribs' feet (4.14 in). */
export const FAR_POST: readonly Vec2[] = [
  [8.9, 0],
  [8.75, 3.2],
  [3.85, 9.6],
  [3.85, 35.9],
  [4.9, 37.4],
  [2.6, 41.5],
  [1.95, 49.4],
  [1.8, 101],
  [4.9, CAP + 3.1],
  [4.2, CAP + 3.95],
];
/** Luminaire, heights over the cap: leafed foot sunk in the cap plate, cup for the globe. */
export const FOOT: readonly Row[] = [
  [3.25, -0.35, 1],
  [3.25, 0.5, 1],
];
export const FOOT_LEAVES: readonly Row[] = [
  [3.25, 0.5, 1],
  [3.5, 1.2, 0],
  [4.2, 2.2, 1],
];
export const CUP: readonly Row[] = [
  [4.2, 2.2, 1],
  [4.5, 2.4, 1],
  [4.5, 3.1, 1],
  [3.9, 3.95, 1],
];
export const GLOBE: readonly Row[] = [
  [3.9, 3.2, 2],
  [4.75, 5.4, 0],
  [5.65, 7.6, 1],
  [6.4, 10.2, 0],
  [6.82, 13, 2],
  [7, 16.5, 0],
  [6.9, 18.3, 2],
];
/** Collar under and round the globe's rim (seen from the pavement, so every LOD keeps it), dome, the
 *  cast band round its crown, and the cap. */
export const DOME: readonly Row[] = [
  [6.75, 17.75, 2],
  [7.7, 18.05, 0],
  [7.7, 18.75, 2],
  [6.7, 18.95, 0],
  [5.95, 19.7, 1],
  [5.05, 20.8, 0],
  [4.05, 21.7, 2],
  [4.28, 21.75, 0],
  [4.1, 22, 0],
  [4.1, 22.4, 0],
  [4.28, 22.5, 1],
  [4.25, 22.9, 0],
  [3.1, 23, 1],
  [0, 23.6, 2],
];
/** Acorn finial in its leaf cup. */
export const FINIAL: readonly Row[] = [
  [1, 23.05, 2],
  [1, 23.75, 0],
  [1.25, 24.5, 2],
  [0.98, 24.6, 0],
  [0.85, 25.3, 1],
  [0.4, 25.8, 0],
  [0, 26, 2],
];

/** LOD1 closes the vase straight onto the column. */
export const VASE_LIP_FAR: readonly Row[] = [
  [2.45, 48.2, 1],
  [2.75, 49.2, 1],
  [1.6, 49.4, 1],
];
