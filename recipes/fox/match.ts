// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const FOX_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [0.96, 0.96, 0.96],
      [0.91, 0.91, 0.91],
      [0.88, 0.86, 0.88],
      [1.14, 1.15, 1.14],
    ],
    hind: [
      [0.97, 0.97, 0.97],
      [1.08, 1.09, 1.09],
      [0.98, 0.96, 0.95],
      [0.95, 0.98, 1.03],
    ],
    trunk: [
      [1.06, 1.09, 1.08],
      [1.18, 1.22, 1.21],
      [1.04, 1.03, 1.01],
      [1.08, 1.12, 1.34],
    ],
    head: [1.05, 1.06, 1.05],
    tail: [1.17, 1.15, 1.12],
  },
  2: {
    fore: [
      [0.84, 0.86, 0.89],
      [1.05, 1.04, 1.03],
      [1.1, 1.27, 1.14],
      [1.33, 1.28, 1.31],
    ],
    hind: [
      [0.82, 0.84, 0.87],
      [0.73, 0.71, 0.71],
      [0.68, 0.75, 0.77],
      [0.98, 0.87, 0.84],
    ],
    trunk: [
      [0.82, 0.83, 0.79],
      [1.23, 1.4, 1.54],
      [1.13, 0.91, 0.61],
      [1, 0.95, 0.76],
    ],
    head: [0.85, 0.69, 0.64],
    tail: [1.11, 0.89, 0.72],
    cards: 1.1,
  },
};
