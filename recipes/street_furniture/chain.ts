// Welded chain between two points: closed twisted links, alternate ones turned a quarter, on a slack
// curve. The hydrant's cap chains.

import { dmath, type Mesh, merge, sweep, type Vec3 } from '@developerz.ai/ts23d';
import { BLACK, ENAMEL } from './materials.ts';

/** Twisted-link chain hanging from `a` to `b` with `sag` metres of slack. */
export function chain(a: Vec3, b: Vec3, sag: number, links: number, sides: number): Mesh {
  const at = (t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t - sag * 4 * t * (1 - t),
  ];
  const wire = 0.0022;
  const out: Mesh[] = [];
  for (let k = 0; k < links; k++) {
    const [p, q] = [at((k - 0.18) / links), at((k + 1.18) / links)];
    const mid: Vec3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const half = dmath.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / 2;
    const u: Vec3 = [(q[0] - p[0]) / 2 / half, (q[1] - p[1]) / 2 / half, (q[2] - p[2]) / 2 / half];
    // Alternate links lie across and along the hang.
    const flat: Vec3 = [-u[1], u[0], 0];
    const fl = dmath.hypot(flat[0], flat[1]) || 1;
    const s: Vec3 = [flat[0] / fl, flat[1] / fl, 0];
    const w: Vec3 =
      k % 2 === 0
        ? s
        : [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
    const wide = 0.0062;
    const path = [0, 1, 2, 3, 4, 5, 6].map((j): Vec3 => {
      const t = ((j % 6) / 6) * Math.PI * 2;
      const [c, d] = [dmath.cos(t) * (half + wire), dmath.sin(t) * wide];
      return [
        mid[0] + u[0] * c + w[0] * d,
        mid[1] + u[1] * c + w[1] * d,
        mid[2] + u[2] * c + w[2] * d,
      ];
    });
    out.push(
      sweep({ section: { radius: wire, segments: sides }, path, color: BLACK, strip: ENAMEL }),
    );
  }
  return merge(out);
}
