// The far mesh's paws: the leg widened into a foot (a ring inside the leg, the instep round its end,
// the toes, a flat sole on the ground), so the two read as one limb. A blob set under the cut end of
// the leg's tube read as a clog with light behind the heel. Eight corners a ring; the middle of the
// front is drawn in and dark, the gap between the toes.

import { dmath, loft, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { v3 } from '../_lib/creature/curve.ts';
import type { SkinNode } from '../_lib/creature/skin.ts';

/** Corners of a ring, degrees off the toes' direction; the first is the gap between them. */
const CORNERS = [0, 30, 75, 130, 180, 230, 285, 330] as const;

/** How far forward that gap reaches ÷ the foot's: behind the toes beside it, which reach cos 30°
 *  (0.87). At 0.88 it stood out between them as a beak. */
const GAP = 0.76;

/** Half-sizes of the foot, metres: along, across, and the instep's height. */
export type FootSize = readonly [number, number, number];

/** The paw at `at` (its centre on the ground) under the leg whose chain ends in `above` and `end`. */
export function farPaw(
  at: Vec3,
  size: FootSize,
  end: SkinNode,
  above: SkinNode,
  paint: (p: Vec3) => Vec3,
): Mesh {
  const [sx, sy, sz] = size;
  const turn = CORNERS.map((d) => {
    const a = (d * Math.PI) / 180;
    return [dmath.cos(a), dmath.sin(a)] as const;
  });
  const foot = (z: number, back: number, front: number, wide: number): Vec3[] =>
    turn.map(([c, s], k): Vec3 => {
      const reach = c > 0 ? front : back;
      return [at[0] + sx * reach * c * (k === 0 ? GAP : 1), at[1] + sy * wide * s, z * sz];
    });
  /** A ring round the leg's own axis at height `z`. */
  const round = (z: number, r: number): Vec3[] => {
    const c = v3.lerp(end.at, above.at, (z - end.at[2]) / (above.at[2] - end.at[2]));
    return turn.map(([x, y]): Vec3 => [c[0] + r * x, c[1] + r * y, z]);
  };
  return loft({
    rings: [
      foot(0, 0.92, 1, 0.94),
      foot(0.38, 1, 1.08, 1.04),
      foot(0.85, 0.96, 0.8, 0.94),
      round(sz * 1.5, end.r * 0.95),
    ],
    color: (ring, i, p) => v3.mul(paint(p), i < 3 && ring.indexOf(p) === 0 ? 0.45 : 1),
    capStart: true,
    capEnd: true,
  });
}
