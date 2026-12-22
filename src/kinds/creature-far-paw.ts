// Far-LOD paws (LOD2): the leg widened into a foot. A ring inside the leg, one just outside it at the
// ankle, then the instep sloping forward to the toes and a flat sole on the ground (the flat is the
// support polygon): one surface from the leg to the ground. A dome set round the leg's end showed its
// rim all the way round and read as a clog. The front edge is cut into four toes, darker between them,
// for twelve corners a ring.

import { dmath, type Mesh, type Vec3 } from '../core/index.ts';
import { loft } from '../primitives/index.ts';
import type { Limb } from './creature-bones.ts';
import { v3 } from './creature-curve.ts';

/** Corners of a ring, degrees off the toes' direction: a toe at 23 and 68, the gaps at 0 and 45. */
const CORNERS = [0, 23, 45, 68, 100, 142, 180, 218, 260, 292, 315, 337] as const;
const GAPS: readonly number[] = [0, 45, 315];
/** How far a gap is cut in ÷ the foot's half-width. */
const CUT = 0.2;

/** A section of the foot: height ÷ the instep's, how far back and forward of the foot's centre ÷ its
 *  half-length, half-width ÷ its half-width, and how deep the toes are cut there. */
const FOOT = [
  { z: 0, back: 0.9, front: 0.93, wide: 0.92, toes: 1 },
  { z: 0.28, back: 1, front: 1, wide: 1.06, toes: 1 },
  { z: 0.68, back: 0.96, front: 0.84, wide: 0.94, toes: 0.6 },
] as const;

/** Rounded-box radius share at an angle: feet are squarer than an ellipse. */
const POWER = 2 / 2.5;
const square = (v: number): number => Math.sign(v) * dmath.pow(Math.abs(v), POWER);

/** The paw of a far leg of radius `r` at the ankle, coloured by `paint` (the coat of its outer
 *  face; the gaps between the toes and the sole darker, unless `flat`). */
export function farPaw(l: Limb, r: number, paint: (p: Vec3) => Vec3, flat = false): Mesh {
  const [sx, sy, sz] = l.footSize;
  // A bear's foot is low for its leg: the instep stands at least as high as the leg is thick.
  const tall = Math.max(sz, 1.4 * r);
  const ankle = l.joints[l.joints.length - 1] ?? l.foot;
  const above = l.joints[l.joints.length - 2] ?? ankle;
  const turn = CORNERS.map((d) => {
    const a = (d * Math.PI) / 180;
    return [dmath.cos(a), dmath.sin(a)] as const;
  });
  // A hoof has no toes to part.
  const gap = (k: number): number => (!l.hoof && GAPS.includes(CORNERS[k] ?? 180) ? 1 : 0);
  const foot = FOOT.map((s) => {
    const mid = l.foot[0] + ((s.front - s.back) / 2) * sx;
    const half = ((s.front + s.back) / 2) * sx;
    return turn.map(([c, n], k): Vec3 => {
      const cut = CUT * s.toes * gap(k) * sy;
      return [
        mid + half * square(c) - cut * c,
        l.foot[1] + sy * s.wide * square(n) - cut * n,
        s.z * tall,
      ];
    });
  });
  /** A ring round the leg's own axis at height `z`. */
  const round = (z: number, radius: number): Vec3[] => {
    const at = v3.lerp(ankle, above, Math.min(1, (z - ankle[2]) / (above[2] - ankle[2] || 1)));
    return turn.map(([c, n]): Vec3 => [at[0] + radius * c, at[1] + radius * n, z]);
  };
  // Proud of the leg in front, flush with it behind: there the heel runs straight up into the leg.
  const flush = round(tall * 0.98, r);
  const instep = round(tall * 0.98, r * 1.25).map((p, k) =>
    (turn[k]?.[0] ?? 0) < -0.1 ? (flush[k] ?? p) : p,
  );
  const rings = [...foot, instep, round(tall * 1.22, r * 0.8)];
  return loft({
    rings,
    color: (ring, i, p) => {
      const coat = paint([p[0], l.foot[1] + sy, p[2]]);
      if (flat) return coat;
      const between = i < FOOT.length && gap(ring.indexOf(p)) ? 0.4 : 1;
      return v3.mul(coat, between * (i === 0 ? 0.7 : 1));
    },
    capStart: true,
    capEnd: true,
  });
}
