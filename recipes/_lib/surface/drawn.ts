// How far a texture is drawn out: its length up a face against its length across it, 1 when both are as
// large. A strip laid once over a tall face keeps its scale along the face and loses it up the face, and
// gravel turns into blades, bricks into planks. Larger both ways is no fault here: far off nobody counts
// bricks (`stretchedShare` in ../hull/stretch.ts measures the size itself).

import {
  dmath,
  type Mesh,
  materialOf,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The area of `m` on `strips` (m²), and the share of it (0..1) drawn out more than `limit` times. Call it
 *  on a mesh of the compile that maps them. */
export function drawnOut(
  m: Mesh,
  strips: readonly StripId[],
  limit = 1.6,
): { area: number; share: number } {
  const rects = strips.map((id) => ({ r: stripRect(id), tall: materialOf(id).recipe.scaleMetres }));
  let [area, bad] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const at = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [p, q, s] = at.map(
      (v): Vec3 => [
        m.positions[v * 3] ?? 0,
        m.positions[v * 3 + 1] ?? 0,
        m.positions[v * 3 + 2] ?? 0,
      ],
    );
    const middle = at.reduce((sum, v) => sum + (m.uvs[v * 2 + 1] ?? 0) / 3, 0);
    const on = rects.find(({ r }) => middle > r.v0 && middle < r.v1);
    if (!on || !p || !q || !s) continue;
    const { r, tall } = on;
    const [a, b, c] = at.map((v) => [
      ((m.uvs[v * 2] ?? 0) / (r.u1 - r.u0)) * r.metres,
      (((m.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0)) * tall,
    ]);
    const [du1, dv1] = [(b?.[0] ?? 0) - (a?.[0] ?? 0), (b?.[1] ?? 0) - (a?.[1] ?? 0)];
    const [du2, dv2] = [(c?.[0] ?? 0) - (a?.[0] ?? 0), (c?.[1] ?? 0) - (a?.[1] ?? 0)];
    const [e, f] = [sub(q, p), sub(s, p)];
    const size =
      dmath.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) /
      2;
    area += size;
    const det = du1 * dv2 - du2 * dv1;
    // One step of texture along the strip, and one across it, in the world: the two axes of the ellipse
    // a round spot becomes.
    let [uu, uv, vv] = [0, 0, 0];
    for (const k of [0, 1, 2] as const) {
      const [u, v] = [e[k] * dv2 - f[k] * dv1, f[k] * du1 - e[k] * du2];
      uu += u * u;
      uv += u * v;
      vv += v * v;
    }
    const h = dmath.hypot(uu - vv, 2 * uv);
    const flat = Math.abs(det) < 1e-9 || uu + vv - h < 1e-12 * (uu + vv);
    if (flat || Math.sqrt((uu + vv + h) / (uu + vv - h)) > limit) bad += size;
  }
  return { area, share: area > 0 ? bad / area : Number.NaN };
}
