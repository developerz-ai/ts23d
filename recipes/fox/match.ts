// What the far LODs' colours are multiplied by to look like LOD0's (wild-match.ts): LOD0's mean over
// theirs, per body region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper
// leg. Trunk: belly fringe, lower and upper flank, back.

import type { Wild } from '../_lib/creature/wild.ts';

export const FOX_MATCH: NonNullable<Wild['match']> = {
  1: {
    fore: [
      [0.94, 0.94, 0.93],
      [1.05, 1.06, 1.06],
      [0.88, 0.86, 0.87],
      [1.17, 1.21, 1.21],
    ],
    hind: [
      [0.96, 0.96, 0.97],
      [0.99, 0.99, 0.99],
      [1.08, 1.09, 1.08],
      [0.99, 1, 1.01],
    ],
    trunk: [
      [1.15, 1.19, 1.18],
      [1.13, 1.19, 1.2],
      [1.05, 1.04, 1.03],
      [1.07, 1.1, 1.25],
    ],
    head: [1.02, 1.02, 1.01],
    tail: [1.18, 1.18, 1.17],
  },
  2: {
    fore: [
      [0.82, 0.84, 0.87],
      [1.31, 1.31, 1.28],
      [1.43, 1.7, 1.55],
      [0.97, 0.88, 0.86],
    ],
    hind: [
      [0.82, 0.84, 0.87],
      [0.87, 0.85, 0.84],
      [0.61, 0.67, 0.7],
      [0.97, 0.83, 0.79],
    ],
    trunk: [
      [0.79, 0.74, 0.65],
      [1.27, 1.47, 1.64],
      [1.16, 0.99, 0.73],
      [1, 0.97, 0.81],
    ],
    head: [0.89, 0.74, 0.71],
    tail: [1.1, 0.85, 0.68],
    cards: 1.1,
  },
};
