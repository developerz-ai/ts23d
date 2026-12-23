// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const WOLF_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [0.94, 0.94, 0.94],
      [1.09, 1.1, 1.1],
      [1.01, 1.02, 1.03],
      [1.08, 1.09, 1.06],
    ],
    hind: [
      [1, 1.01, 1.01],
      [1.04, 1.05, 1.05],
      [1.07, 1.09, 1.07],
      [1.01, 1, 1.01],
    ],
    trunk: [
      [1.08, 1.1, 1.05],
      [1.02, 1.01, 1.01],
      [0.96, 0.96, 0.96],
      [1.06, 1.07, 1.06],
    ],
    head: [1.1, 1.11, 1.09],
    tail: [1.04, 1.04, 1.03],
  },
  2: {
    fore: [
      [0.9, 0.9, 0.93],
      [0.82, 0.8, 0.76],
      [0.71, 0.64, 0.63],
      [0.92, 0.9, 0.92],
    ],
    hind: [
      [0.9, 0.9, 0.92],
      [0.51, 0.47, 0.45],
      [0.9, 0.86, 0.85],
      [0.68, 0.65, 0.71],
    ],
    trunk: [
      [1.34, 1.36, 1.24],
      [1.08, 1.06, 1.11],
      [0.98, 0.93, 0.92],
      [0.83, 0.8, 0.8],
    ],
    head: [0.83, 0.77, 0.77],
    tail: [0.86, 0.83, 0.83],
    cards: 1.15,
  },
};
