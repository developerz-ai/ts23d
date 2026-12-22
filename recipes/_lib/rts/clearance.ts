// How far a piece of clothing stands off the one under it, surface against surface: a point of the one is
// looked at along the level line out from the figure's axis, where that leaves the other. (Corners against
// corners missed a fold that came through between them.) For tests.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

const corner = (m: Mesh, i: number): Vec3 => {
  const v = (m.indices[i] ?? 0) * 3;
  return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
};

/** How far out `coat` reaches at a height, towards (x, y): 0 where there is none. */
export function reach(coat: readonly Mesh[], [x, y, z]: Vec3): number {
  const l = dmath.hypot(x, y);
  const [dx, dy] = [x / l, y / l];
  let far = 0;
  for (const m of coat)
    for (let t = 0; t < m.indices.length; t += 3) {
      const at = [corner(m, t), corner(m, t + 1), corner(m, t + 2)];
      const [a, b] = at.flatMap((p, k): [number, number][] => {
        const q = at[(k + 1) % 3] ?? p;
        if (p[2] < z === q[2] < z) return [];
        const s = (z - p[2]) / (q[2] - p[2]);
        return [[p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]];
      });
      if (!a || !b) continue;
      const [sa, sb] = [a[0] * dy - a[1] * dx, b[0] * dy - b[1] * dx];
      if (sa * sb > 0 || sa === sb) continue;
      const s = sa / (sa - sb);
      far = Math.max(far, (a[0] + (b[0] - a[0]) * s) * dx + (a[1] + (b[1] - a[1]) * s) * dy);
    }
  return far;
}

/** Points looked at along each side of a triangle. */
const LOOK = 6;

/**
 * Metres that the faces of `cloth` looking out, where they are below `under` metres of height, stand off
 * `coat` at the least, and how many places were looked at. A place with no coat behind it counts as bare: −1.
 */
export function clearance(
  cloth: Mesh,
  coat: readonly Mesh[],
  under: number,
): { readonly least: number; readonly looked: number } {
  let [least, looked] = [Infinity, 0];
  for (let t = 0; t < cloth.indices.length; t += 3) {
    const [a, b, c] = [corner(cloth, t), corner(cloth, t + 1), corner(cloth, t + 2)];
    const at = (i: number, j: number): Vec3 => [
      a[0] + ((b[0] - a[0]) * i + (c[0] - a[0]) * j) / LOOK,
      a[1] + ((b[1] - a[1]) * i + (c[1] - a[1]) * j) / LOOK,
      a[2] + ((b[2] - a[2]) * i + (c[2] - a[2]) * j) / LOOK,
    ];
    const [x, y] = at(LOOK / 3, LOOK / 3);
    const v = (cloth.indices[t] ?? 0) * 3;
    const [nx, ny] = [cloth.normals[v] ?? 0, cloth.normals[v + 1] ?? 0];
    // Its outside, not the sides and the hem that turn in.
    if (nx * x + ny * y < 0.6 * dmath.hypot(x, y)) continue;
    for (let i = 0; i <= LOOK; i++)
      for (let j = 0; i + j <= LOOK; j++) {
        const p = at(i, j);
        if (p[2] > under) continue;
        const r = reach(coat, p);
        least = Math.min(least, r > 0 ? dmath.hypot(p[0], p[1]) - r : -1);
        looked++;
      }
  }
  return { least, looked };
}

/** How far forward `m` reaches at `y`, `z`: the X where its triangles cross that line. */
export function frontAt(m: Mesh | null | undefined, y: number, z: number): number {
  let best = Number.NEGATIVE_INFINITY;
  for (let t = 0; m && t < m.indices.length; t += 3) {
    const [a, b, c] = [corner(m, t), corner(m, t + 1), corner(m, t + 2)];
    const d = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / d;
    const v = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / d;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6)
      best = Math.max(best, a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]));
  }
  return best;
}
