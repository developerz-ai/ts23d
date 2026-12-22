// Cut painted plates where their texture band ends. A trim strip repeats along U only: a face
// taller than one band either squeezes the band (every chip becomes a dash) or has to be cut into
// rows. `bandCut` cuts each triangle on the band planes and gives the triangle on the other side
// of a cut edge the same vertex, so a closed body stays closed (QA finds what a mast stands in by
// asking whether its foot is inside a solid).

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';

export interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly c: Vec3;
  readonly uv: readonly [number, number];
}

/** One convex piece of a triangle, already triangulated: corner triples. */
export type Piece = readonly (readonly [Corner, Corner, Corner])[];

/** What one triangle asks for: the axis its band runs up and the planes to cut it on. */
export interface Cuts {
  readonly axis: 0 | 1 | 2;
  readonly planes: readonly number[];
}

/** Closer than this to a plane (m), a corner counts as lying on it. */
const ON = 5e-4;

const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Twice the area vector of a triangle. */
export const cross = (a: Vec3, b: Vec3, c: Vec3): Vec3 => {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};
const size = (v: Vec3): number => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
const apart = (a: Vec3, b: Vec3): number => size([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);

/** A triangle's three corners. */
export function cornersOf(m: Mesh, t: number): [Corner, Corner, Corner] {
  const read = (k: number): Corner => {
    const i = m.indices[t + k] ?? 0;
    const v3 = (a: Float32Array): Vec3 => [a[i * 3] ?? 0, a[i * 3 + 1] ?? 0, a[i * 3 + 2] ?? 0];
    return {
      p: v3(m.positions),
      n: v3(m.normals),
      c: v3(m.colors),
      uv: [m.uvs[i * 2] ?? 0, m.uvs[i * 2 + 1] ?? 0],
    };
  };
  return [read(0), read(1), read(2)];
}

/**
 * Triangles of a convex outline whose sides may carry extra points in a line: ears by shortest
 * new edge, never an ear without area, never one that leaves the rest without area.
 */
export function ears(outline: readonly Corner[]): Piece {
  const [p, q, r] = outline;
  if (outline.length === 3 && p && q && r) return [[p, q, r]];
  const left = [...outline];
  const out: [Corner, Corner, Corner][] = [];
  const area = (q: readonly Corner[]): number =>
    q.slice(2).reduce((s, c, i) => {
      const [a, b] = [q[0], q[i + 1]];
      return a && b ? s + size(cross(a.p, b.p, c.p)) : s;
    }, 0);
  while (left.length >= 3) {
    let best = -1;
    let bestLen = Infinity;
    const total = area(left);
    for (let i = 0; i < left.length; i++) {
      const [a, b, c] = [
        left[(i + left.length - 1) % left.length],
        left[i],
        left[(i + 1) % left.length],
      ];
      if (!a || !b || !c) continue;
      const own = size(cross(a.p, b.p, c.p));
      const len = apart(a.p, c.p);
      if (own < 1e-9 || (left.length > 3 && total - own < 1e-9) || len >= bestLen) continue;
      best = i;
      bestLen = len;
    }
    if (best < 0) break;
    const [a, b, c] = [
      left[(best + left.length - 1) % left.length],
      left[best],
      left[(best + 1) % left.length],
    ];
    if (a && b && c) out.push([a, b, c]);
    left.splice(best, 1);
  }
  return out;
}

/**
 * Cut every triangle on the planes `ask` names for it (null: leave it whole). Returns, per
 * triangle of `m`, its pieces from the lowest band up; a whole triangle is one piece, split only
 * where a neighbour's cut meets one of its sides.
 */
export function bandCut(
  m: Mesh,
  ask: (corners: readonly [Corner, Corner, Corner], t: number) => Cuts | null,
): Piece[][] {
  const at = (q: Corner): string => `${q.p[0]},${q.p[1]},${q.p[2]}`;
  /** A side's two ends in an order both its triangles agree on. */
  const ends = (a: Corner, b: Corner): readonly [Corner, Corner, string] => {
    const [ka, kb] = [at(a), at(b)];
    return ka < kb ? [a, b, `${ka}|${kb}`] : [b, a, `${kb}|${ka}`];
  };
  const tris: { corners: [Corner, Corner, Corner]; cuts: Cuts | null }[] = [];
  const sides = new Map<string, { t: number; p: Vec3 }[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const corners = cornersOf(m, t);
    const cuts = ask(corners, t);
    tris.push({ corners, cuts });
    if (!cuts) continue;
    const k = cuts.axis;
    for (const [i, from] of corners.entries()) {
      const [a, b, key] = ends(from, corners[(i + 1) % 3] ?? from);
      for (const plane of cuts.planes) {
        const [da, db] = [a.p[k] - plane, b.p[k] - plane];
        if (Math.abs(da) < ON || Math.abs(db) < ON || da > 0 === db > 0) continue;
        const f = da / (da - db);
        const list = sides.get(key) ?? [];
        if (list.some((q) => Math.abs(q.t - f) < 1e-6)) continue;
        const p = mixed(a.p, b.p, f);
        list.push({
          t: f,
          p: [k === 0 ? plane : p[0], k === 1 ? plane : p[1], k === 2 ? plane : p[2]],
        });
        sides.set(key, list);
      }
    }
  }
  return tris.map(({ corners, cuts }) => {
    const outline: Corner[] = [];
    for (const [i, from] of corners.entries()) {
      const to = corners[(i + 1) % 3] ?? from;
      const [a, b, key] = ends(from, to);
      outline.push(from);
      const cutsHere = [...(sides.get(key) ?? [])].sort((q, r) =>
        a === from ? q.t - r.t : r.t - q.t,
      );
      for (const { t, p } of cutsHere)
        outline.push({
          p,
          n: mixed(a.n, b.n, t),
          c: mixed(a.c, b.c, t),
          uv: [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t],
        });
    }
    if (!cuts || cuts.planes.length === 0) return [ears(outline)];
    const k = cuts.axis;
    const edges = [Number.NEGATIVE_INFINITY, ...cuts.planes, Infinity];
    return edges.slice(1).map((hi, i) => {
      const lo = edges[i] ?? 0;
      // What only lies on a band's lower plane belongs to the band below it, or it is laid twice.
      if (outline.every((q) => q.p[k] <= lo + ON)) return [];
      return ears(outline.filter((q) => q.p[k] >= lo - ON && q.p[k] <= hi + ON));
    });
  });
}
