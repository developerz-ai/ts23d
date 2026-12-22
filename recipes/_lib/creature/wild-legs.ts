// Where a coat's long hair ends on the legs. Not at a ruled height: the edge wanders and fades over
// a hand's width, so the trunk's shag runs out into the legs' close hair, and behind the forearm and
// the shank, elbow to wrist and stifle to hock, a feather of longer hair hangs on below it. Plain
// functions of a body point, for a coat's length, density and colour.

import type { Vec3 } from '@developerz.ai/ts23d';
import { noise3, smooth, toSegment } from './wild-marks.ts';

export interface LegHair {
  /** 0 on the close hair of the lower leg → 1 in the trunk's coat, over a wandering edge. */
  readonly rise: (p: Vec3) => number;
  /** 0..1 on the back of the forearm and the shank, thinning out at the wrist and the hock. */
  readonly feather: (p: Vec3) => number;
}

/** Joints of one leg, trunk → ground: shoulder or hip, elbow or stifle, wrist or hock, foot. */
type Joints = readonly Vec3[];

/**
 * `height`: at the shoulder. `edge`: where the long hair starts and where it is full, × `height`;
 * `radius`: of the leg at the elbow, metres.
 */
export function legHair(
  legs: readonly Joints[],
  { height, radius, edge }: { height: number; radius: number; edge: readonly [number, number] },
  seed = 17,
): LegHair {
  // Tongues a tenth of the height across, and locks a third of that at their ends.
  const wander = (p: Vec3): number => {
    const at = (k: number): number =>
      2 * noise3((p[0] * k) / height, (p[1] * k) / height, (p[2] * k * 0.4) / height, seed) - 1;
    return height * (0.09 * at(10) + 0.04 * at(31));
  };
  return {
    rise: (p) => smooth(edge[0] * height, edge[1] * height, p[2] + wander(p)),
    feather: (p) => {
      const q: Vec3 = [p[0], Math.abs(p[1]), p[2]];
      let most = 0;
      for (const [, a, b] of legs) {
        if (!a || !b) continue;
        const { d, t } = toSegment(q, a, b);
        if (d > radius * 3) continue;
        const behind = a[0] + (b[0] - a[0]) * t - q[0];
        const along = smooth(1, 0.75, t) * smooth(-0.05, 0.05, t);
        most = Math.max(most, smooth(0.25, 0.85, behind / radius) * along);
      }
      return most;
    },
  };
}
