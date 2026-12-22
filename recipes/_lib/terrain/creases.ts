// A measure for tests: how broken a rock looks. An edge is a crease where the two faces that meet there
// turn by a visible angle and are shaded apart; an edge with one normal per corner is a soft bend.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

/** Metres of crease sharper than `degrees` per square metre of `m`. */
export function creases(m: Mesh, degrees: number): number {
  const P = m.positions;
  const p = (v: number): Vec3 => [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
  const shade = (v: number): Vec3 => [
    m.normals[v * 3] ?? 0,
    m.normals[v * 3 + 1] ?? 0,
    m.normals[v * 3 + 2] ?? 0,
  ];
  const key = (v: Vec3): string => v.map((x) => Math.round(x * 1e4)).join();
  const least = dmath.cos((degrees * Math.PI) / 180);
  const open = new Map<string, { readonly n: Vec3; readonly at: ReadonlyMap<string, Vec3> }>();
  let [area, long] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map(p);
    if (!a || !b || !c) continue;
    const [u, w] = [
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const,
    ];
    const x: Vec3 = [
      u[1] * w[2] - u[2] * w[1],
      u[2] * w[0] - u[0] * w[2],
      u[0] * w[1] - u[1] * w[0],
    ];
    const size = dmath.norm(x) || 1;
    area += size / 2;
    const n: Vec3 = [x[0] / size, x[1] / size, x[2] / size];
    for (let k = 0; k < 3; k++) {
      const [i, j] = [v[k] ?? 0, v[(k + 1) % 3] ?? 0];
      const [from, to] = [p(i), p(j)];
      const edge = [key(from), key(to)].sort().join('|');
      const other = open.get(edge);
      if (!other) {
        open.set(edge, {
          n,
          at: new Map([
            [key(from), shade(i)],
            [key(to), shade(j)],
          ]),
        });
        continue;
      }
      const dot = (q: Vec3, r?: Vec3): number => (r ? q[0] * r[0] + q[1] * r[1] + q[2] * r[2] : 1);
      const split = Math.min(
        dot(shade(i), other.at.get(key(from))),
        dot(shade(j), other.at.get(key(to))),
      );
      if (dot(n, other.n) < least && split < least)
        long += dmath.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    }
  }
  return long / area;
}
