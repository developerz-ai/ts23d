// A far beard's locks. At LOD2 a beard has no cards, and the coarse sculpt it hangs as cannot hold
// a point: it ended in one square edge, a wooden block on the chin. Its lower half is built from
// these instead: a few tapering solid locks, a couple of dozen triangles each, sunk in the mass at
// the top and running to separate points.

import { type Mesh, merge, sweep, type Vec3 } from '@developerz.ai/ts23d';

export interface FarLock {
  /** Its root, inside the mass. */
  readonly from: Vec3;
  readonly to: Vec3;
  /** Its radius at the root, metres. */
  readonly r: number;
}

/** How thick a lock is along its length, × `r`: thin where it leaves the mass, then to a point. */
const TAPER = [0.3, 1, 0.62, 0] as const;
const AT = [0, 0.38, 0.74, 1] as const;

/** The locks as one mesh, `root` at the top to `tip` at the points. */
export function farLocks(locks: readonly FarLock[], root: Vec3, tip: Vec3): Mesh {
  return merge(
    locks.map(({ from, to, r }) => {
      const path = AT.map(
        (t): Vec3 => [
          // (Out off the chest, then back in: a lock hangs in a curve.)
          from[0] + (to[0] - from[0]) * t + 1.2 * r * t * (1 - t),
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t,
        ],
      );
      const m = sweep({
        section: { radius: r, segments: 4 },
        path,
        scale: [...TAPER],
        color: root,
        strip: 'plain',
        // (Both ends are out of sight: one in the mass, the other a point.)
        caps: false,
      });
      const colors = new Float32Array(m.colors);
      for (let v = 0; v < colors.length; v += 3) {
        const t = Math.min(
          1,
          Math.max(0, ((m.positions[v + 2] ?? 0) - from[2]) / (to[2] - from[2])),
        );
        for (let k = 0; k < 3; k++)
          colors[v + k] = (root[k] ?? 0) + ((tip[k] ?? 0) - (root[k] ?? 0)) * t * t;
      }
      return { ...m, colors };
    }),
  );
}
