// Whether two parts of one trunk meet: the check that would have caught the slit between the roots and
// the bole of every tree, each a tube of its own whose end ring tilted its own way.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

const points = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );

/** Widest gap (metres) between the lowest ring of `upper`, its first 12 cm, and the nearest corner of `lower`. */
export function openJoint(lower: Mesh, upper: Mesh): number {
  const [below, above] = [points(lower), points(upper)];
  const foot = Math.min(...above.map((p) => p[2]));
  const ring = above.filter((p) => p[2] < foot + 0.12);
  return Math.max(
    ...ring.map((p) =>
      Math.min(...below.map((q) => dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))),
    ),
  );
}
