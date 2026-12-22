// The front of the built skin, for hair that lies on it (the brows): out from the head's middle axis,
// level with a point, to where the skin ends. The sculpted relief stands millimetres off the warped
// head's own field, and under a heavy ridge the way to the nearest skin leads into the eye socket:
// brows laid on that field were buried in every heavy brow.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { cross, norm, type Surface, sub } from '../bust/kit.ts';
import { hit } from './skin-ray.ts';

/** `skin` within `reach` metres of the points `near`, seen level from the vertical axis at `x`. */
export function skinFront(
  skin: Mesh,
  x: number,
  near: readonly Vec3[],
  reach: number,
): Pick<Surface, 'on' | 'normal'> {
  const P = Float64Array.from(skin.positions);
  const at = (v: number): Vec3 => [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
  const T: number[] = [];
  for (let t = 0; t < skin.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => skin.indices[t + k] ?? 0);
    const [a, b, c] = tri.map(at);
    if (!a || !b || !c) continue;
    const close = (q: Vec3): boolean =>
      [0, 1, 2].every(
        (k) =>
          Math.max(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0) > (q[k] ?? 0) - reach &&
          Math.min(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0) < (q[k] ?? 0) + reach,
      );
    if (near.some(close)) T.push(...tri);
  }
  const front = (p: Vec3): { p: Vec3; n: Vec3 } => {
    const o: Vec3 = [x, 0, p[2]];
    const d = norm(sub(p, o));
    let far = -1;
    let n: Vec3 = d;
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
      const l = hit(o, d, P, a, b, c);
      if (l <= far) continue;
      far = l;
      n = norm(cross(sub(at(b), at(a)), sub(at(c), at(a))));
    }
    return far < 0 ? { p, n } : { p: [o[0] + d[0] * far, d[1] * far, p[2]], n };
  };
  return { on: (p) => front(p).p, normal: (p) => front(p).n };
}
