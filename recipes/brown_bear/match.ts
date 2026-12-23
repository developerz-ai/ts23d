// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const BEAR_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [1.16, 1.17, 1.16],
      [1.05, 1.01, 0.97],
      [1.27, 1.21, 1.14],
      [1.34, 1.37, 1.41],
    ],
    hind: [
      [1.22, 1.24, 1.24],
      [1.04, 1, 0.97],
      [1.26, 1.18, 1.11],
      [1.12, 1.13, 1.14],
    ],
    trunk: [
      [1.49, 1.42, 1.36],
      [1.47, 1.52, 1.64],
      [1.15, 1.18, 1.23],
      [1.32, 1.37, 1.46],
    ],
    head: [1.2, 1.22, 1.25],
    tail: [1.43, 1.45, 1.49],
    cards: 0.8,
  },
  2: {
    fore: [
      [1.43, 1.53, 1.6],
      [0.72, 0.62, 0.54],
      [1.03, 1.24, 1.53],
      [0.94, 0.87, 0.82],
    ],
    hind: [
      [1.43, 1.54, 1.62],
      [0.76, 0.67, 0.58],
      [1.21, 1.38, 1.62],
      [0.56, 0.45, 0.45],
    ],
    trunk: [
      [1.7, 1.7, 1.7],
      [0.91, 0.83, 0.67],
      [1.29, 1.24, 1.14],
      [1.19, 1.14, 1.08],
    ],
    head: [1.01, 0.93, 0.8],
    tail: [1.43, 1.44, 1.45],
    cards: 1.05,
  },
};
