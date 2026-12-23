// Hairs laid on skin are blades two triangles wide, folded where the skin bends. A blade split along
// its length turns one half over there, and a normal on the wrong side of it renders black.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

/** The share of `m`'s area whose triangles face away from their corners' normals; 1 for a mesh with
 *  no area, where there is nothing to be seen at all. */
export function against(m: Mesh): number {
  let [all, wrong] = [0, 0];
  const at = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map((i) => at(m.positions, i));
    if (!a || !b || !c) continue;
    const [u, w] = [b, c].map((q) => [q[0] - a[0], q[1] - a[1], q[2] - a[2]]);
    if (!u || !w) continue;
    const [ux = 0, uy = 0, uz = 0] = u;
    const [wx = 0, wy = 0, wz = 0] = w;
    const n: Vec3 = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const area = dmath.hypot(...n);
    const sum = v.reduce((s, i) => {
      const q = at(m.normals, i);
      return s + q[0] * n[0] + q[1] * n[1] + q[2] * n[2];
    }, 0);
    all += area;
    if (sum < 0) wrong += area;
  }
  return all === 0 ? 1 : wrong / all;
}
