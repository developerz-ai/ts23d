// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const WOLF_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [0.93, 0.93, 0.94],
      [1.09, 1.11, 1.1],
      [1.01, 1.02, 1.03],
      [1.05, 1.06, 1.04],
    ],
    hind: [
      [1, 1.01, 1.01],
      [1.05, 1.07, 1.06],
      [1.08, 1.1, 1.08],
      [0.99, 0.99, 0.99],
    ],
    trunk: [
      [1.1, 1.13, 1.06],
      [1.01, 1.01, 1.01],
      [0.97, 0.97, 0.97],
      [1.07, 1.08, 1.07],
    ],
    head: [1.12, 1.13, 1.1],
    tail: [1.04, 1.05, 1.05],
  },
  2: {
    fore: [
      [0.9, 0.9, 0.93],
      [0.84, 0.82, 0.77],
      [0.76, 0.69, 0.67],
      [0.85, 0.83, 0.85],
    ],
    hind: [
      [0.9, 0.9, 0.92],
      [0.51, 0.47, 0.45],
      [0.91, 0.87, 0.86],
      [0.65, 0.62, 0.68],
    ],
    trunk: [
      [1.59, 1.63, 1.42],
      [1.09, 1.07, 1.12],
      [1, 0.95, 0.94],
      [0.83, 0.8, 0.8],
    ],
    head: [0.83, 0.77, 0.77],
    tail: [0.84, 0.81, 0.82],
    cards: 1.15,
  },
};
