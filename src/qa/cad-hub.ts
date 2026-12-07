// Can a fan of triangles round one shared corner (a hub: a cone's apex, a disc cap's centre) be
// skipped whole by cad-prune.ts? Two triangles that share only their hub O cross beyond O exactly
// when their central projections from O onto a plane in front of O cross: each triangle projects
// to a segment between its two other corners. The fan is safe when every corner lies in front of
// O along one axis and the angular spans of those segments round the axis do not overlap; then no
// two of its triangles meet anywhere but O and their shared edges.

import { dmath } from '../core/index.ts';

/** Overlap of two spans this small (radians) counts as touching, not crossing. */
const TOUCH = 1e-9;

/**
 * `tris`: the fan's triangles; `ids`: welded corner per triangle corner (a vertex index into `P`,
 * the canonical position of that corner); `hub`: the corner they all share.
 */
export function safeFan(
  P: ArrayLike<number>,
  ids: Int32Array,
  tris: ArrayLike<number>,
  hub: number,
): boolean {
  const [ox, oy, oz] = [P[hub * 3] ?? 0, P[hub * 3 + 1] ?? 0, P[hub * 3 + 2] ?? 0];
  const n = tris.length;
  // Unit direction from the hub to each triangle's two other corners, in winding order.
  const d = new Float64Array(n * 6);
  const axis = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = tris[i] ?? 0;
    let m = 0;
    for (let c = 0; c < 3; c++) {
      const v = ids[t * 3 + c] ?? 0;
      if (v === hub) continue;
      if (m === 2) return false;
      const [dx, dy, dz] = [
        (P[v * 3] ?? 0) - ox,
        (P[v * 3 + 1] ?? 0) - oy,
        (P[v * 3 + 2] ?? 0) - oz,
      ];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      d.set([dx / l, dy / l, dz / l], i * 6 + m * 3);
      axis[0] = (axis[0] ?? 0) + dx / l;
      axis[1] = (axis[1] ?? 0) + dy / l;
      axis[2] = (axis[2] ?? 0) + dz / l;
      m++;
    }
    if (m !== 2) return false;
  }
  const [ax, ay, az] = axis as [number, number, number];
  const al = Math.sqrt(ax * ax + ay * ay + az * az);
  if (!(al > 0)) return false;
  const u = [ax / al, ay / al, az / al] as const;
  // Any unit vector not along u, then two axes spanning the plane across it.
  const pick = Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
  const e1 = cross(u, pick);
  const l1 = Math.sqrt(dot(e1, e1));
  const x = [e1[0] / l1, e1[1] / l1, e1[2] / l1] as const;
  const y = cross(u, x);
  const angle = (o: number): number | undefined => {
    const v = [d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0] as const;
    if (!(dot(v, u) > 1e-6)) return undefined;
    return dmath.atan2(dot(v, y), dot(v, x));
  };
  const spans: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [angle(i * 6), angle(i * 6 + 3)];
    if (a === undefined || b === undefined) return false;
    let sweep = b - a;
    while (sweep <= -Math.PI) sweep += 2 * Math.PI;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    // A segment through the axis (sweep π) or along a ray from it (0) has no one-sided span.
    if (!(Math.abs(sweep) > TOUCH && Math.abs(sweep) < Math.PI - TOUCH)) return false;
    const lo = sweep > 0 ? a : b;
    spans.push([lo, lo + Math.abs(sweep)]);
  }
  spans.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (let i = 0; i < spans.length; i++) {
    const end = spans[i]?.[1] ?? 0;
    const next =
      i + 1 < spans.length ? (spans[i + 1]?.[0] ?? 0) : (spans[0]?.[0] ?? 0) + 2 * Math.PI;
    if (spans.length > 1 && end > next + TOUCH) return false;
  }
  return true;
}

type V = readonly [number, number, number];
const dot = (a: V, b: readonly number[]): number =>
  a[0] * (b[0] ?? 0) + a[1] * (b[1] ?? 0) + a[2] * (b[2] ?? 0);
const cross = (a: V, b: readonly number[]): [number, number, number] => [
  a[1] * (b[2] ?? 0) - a[2] * (b[1] ?? 0),
  a[2] * (b[0] ?? 0) - a[0] * (b[2] ?? 0),
  a[0] * (b[1] ?? 0) - a[1] * (b[0] ?? 0),
];
