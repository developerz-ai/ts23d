// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const BEAR_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [1.22, 1.21, 1.2],
      [1.09, 1.04, 0.99],
      [1.32, 1.26, 1.2],
      [1.41, 1.45, 1.49],
    ],
    hind: [
      [1.23, 1.24, 1.23],
      [1.07, 1.03, 0.99],
      [1.35, 1.26, 1.18],
      [1.18, 1.19, 1.2],
    ],
    trunk: [
      [1.55, 1.47, 1.4],
      [1.57, 1.62, 1.7],
      [1.2, 1.23, 1.28],
      [1.36, 1.42, 1.49],
    ],
    head: [1.23, 1.26, 1.32],
    tail: [1.43, 1.45, 1.49],
    cards: 0.8,
  },
  2: {
    fore: [
      [1.52, 1.61, 1.66],
      [0.78, 0.66, 0.56],
      [1.11, 1.33, 1.63],
      [1.01, 0.93, 0.87],
    ],
    hind: [
      [1.47, 1.55, 1.61],
      [0.81, 0.7, 0.6],
      [1.31, 1.48, 1.7],
      [0.62, 0.49, 0.42],
    ],
    trunk: [
      [1.7, 1.7, 1.7],
      [1.01, 0.92, 0.74],
      [1.37, 1.31, 1.21],
      [1.23, 1.18, 1.11],
    ],
    head: [1.06, 0.98, 0.85],
    tail: [1.49, 1.49, 1.49],
    cards: 1.05,
  },
};
