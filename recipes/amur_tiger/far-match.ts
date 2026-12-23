// The far tigers' colours brought to the near one's (wild-match.ts): LOD0's mean over theirs, per body
// region, from both sides and two three-quarter views. Legs: paw, pastern, shank, upper leg. Trunk: belly
// fringe, lower and upper flank, back.

import type { Lod, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { recolour } from '../_lib/creature/wild.ts';
import { type Match, type MatchFrame, matched } from '../_lib/creature/wild-match.ts';
import { HEAD_PIVOT, SK } from './skeleton.ts';

const TIGER_MATCH: Readonly<Record<1 | 2, Match>> = {
  1: {
    fore: [
      [0.92, 0.92, 0.92],
      [1.04, 1.04, 1.04],
      [1.13, 1.13, 1.13],
      [1.07, 1.07, 1.07],
    ],
    hind: [
      [0.92, 0.92, 0.92],
      [1.06, 1.06, 1.06],
      [1.1, 1.1, 1.1],
      [1.15, 1.15, 1.15],
    ],
    trunk: [
      [0.96, 0.96, 0.96],
      [1.06, 1.06, 1.06],
      [1.2, 1.2, 1.2],
      [1.11, 1.11, 1.11],
    ],
    head: [1.09, 1.09, 1.09],
    tail: [1.26, 1.26, 1.26],
  },
  2: {
    fore: [
      [1.15, 1.15, 1.15],
      [0.88, 0.88, 0.88],
      [1.13, 1.13, 1.13],
      [0.78, 0.78, 0.78],
    ],
    hind: [
      [1.06, 1.06, 1.06],
      [1.01, 1.01, 1.01],
      [1.14, 1.14, 1.14],
      [0.78, 0.78, 0.78],
    ],
    trunk: [
      [1.7, 1.7, 1.7],
      [1.12, 1.12, 1.12],
      [1.12, 1.12, 1.12],
      [1.18, 1.18, 1.18],
    ],
    head: [1.26, 1.26, 1.26],
    tail: [0.95, 0.95, 0.95],
  },
};

const { fore, hind } = SK;
export const TIGER_FRAME: MatchFrame = {
  height: 0.95,
  limbR: 0.08,
  tailRoot: SK.tailRoot,
  head: { atlas: HEAD_PIVOT },
  legs: [
    {
      name: 'fore',
      joints: [fore.shoulder, fore.elbow, fore.wrist],
      radii: [0.09, 0.082, 0.057],
      foot: [fore.paw[0], fore.paw[1], 0],
    },
    {
      name: 'hind',
      joints: [hind.hip, hind.knee, hind.hock],
      radii: [0.1, 0.066, 0.04],
      foot: [hind.paw[0], hind.paw[1], 0],
    },
  ],
};

/** A finished part of the tiger, its world offset `at`, in LOD0's colours; LOD0 as it is. The tail hangs
 *  beside the hind legs: it is told by its name. */
export function likeNear(mesh: Mesh, lod: Lod, at: Vec3 = [0, 0, 0], tail = false): Mesh {
  if (lod === 0) return mesh;
  const match = TIGER_MATCH[lod];
  const factor = matched(match, TIGER_FRAME);
  return recolour(mesh, at, (p, _n, c) => {
    const k = tail ? match.tail : factor(p);
    return [c[0] * k[0], c[1] * k[1], c[2] * k[2]];
  });
}
