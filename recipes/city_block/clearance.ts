// How near a mesh comes to walls and traffic, measured on whole triangles: a limb or a leaf card can cross
// a wall, or hang over a street, with every corner of it outside. For tests.

import { dmath, type Mesh, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { distToLine, inPoly } from './edges.ts';

export interface Road {
  readonly line: readonly Vec2[];
  /** Half its width, metres. */
  readonly half: number;
}

export interface Clearance {
  /** Furthest any of the mesh reaches into a footprint, metres; 0 when none does. */
  readonly deepest: number;
  /** Lowest point of it over a carriageway, metres; Infinity when none is. */
  readonly lowest: number;
  /** Triangles over a carriageway. */
  readonly over: number;
}

/** Metres between the points a triangle is looked at in. */
const NET = 0.1;
/** What a triangle that only nicks a footprint between those points counts as, metres. */
const NICK = 1e-3;

/** Whether the segments a–b and c–d cross. */
function crossing(a: Vec3, b: Vec3, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2 | Vec3, q: Vec2 | Vec3, r: Vec2 | Vec3): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export function clearance(
  m: Mesh,
  rings: readonly (readonly Vec2[])[],
  roads: readonly Road[],
): Clearance {
  const at = (v: number): Vec3 => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const walls = rings.map((ring) => ({
    ring,
    closed: [...ring, ring[0] ?? ([0, 0] as const)],
    box: [0, 1].map((k) => {
      const c = ring.map((p) => p[k] ?? 0);
      return [Math.min(...c), Math.max(...c)] as const;
    }),
  }));
  let [deepest, lowest, over] = [0, Infinity, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => at(m.indices[t + k] ?? 0));
    const [a, b, c] = tri;
    if (!a || !b || !c) continue;
    const near = walls.filter(({ box }) =>
      box.every(([lo, hi], k) => {
        const s = tri.map((p) => p[k] ?? 0);
        return Math.min(...s) < hi && Math.max(...s) > lo;
      }),
    );
    const size = Math.max(
      dmath.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      dmath.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]),
      dmath.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]),
    );
    const streets = roads.filter((o) => distToLine([a[0], a[1]], o.line) < o.half + size);
    if (near.length === 0 && streets.length === 0) continue;
    for (const { closed } of near)
      for (let i = 0; i + 1 < closed.length; i++) {
        const p: Vec2 = closed[i] ?? [0, 0];
        const q: Vec2 = closed[i + 1] ?? [0, 0];
        if (crossing(a, b, p, q) || crossing(b, c, p, q) || crossing(c, a, p, q))
          deepest = Math.max(deepest, NICK);
      }
    const n = Math.max(1, Math.ceil(size / NET));
    let street = false;
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        const p = [0, 1, 2].map(
          (k) => ((a[k] ?? 0) * (n - i - j) + (b[k] ?? 0) * i + (c[k] ?? 0) * j) / n,
        );
        const [x = 0, y = 0, z = 0] = p;
        for (const { ring, closed } of near)
          if (inPoly([x, y], ring)) deepest = Math.max(deepest, distToLine([x, y], closed));
        if (!streets.some((o) => distToLine([x, y], o.line) < o.half)) continue;
        street = true;
        lowest = Math.min(lowest, z);
      }
    if (street) over++;
  }
  return { deepest, lowest, over };
}
