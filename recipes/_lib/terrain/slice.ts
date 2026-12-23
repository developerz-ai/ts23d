// Large flat rock faces cut into courses one strip row high, so that `ribbonUV` can lay a fine grain on
// them: a split slab is a few polygons a metre and a half across, and a strip row stands for a third
// of a metre. The cuts lie in the face, so the form and its shading stay as they were. Where a cut ends
// on an edge, the face across that edge gets the same corner: without it the two would only nearly meet.

import { type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';

type Corner = readonly [p: Vec3, n: Vec3, c: Vec3];

const between = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The part of a convex polygon with `side` · (p[axis] − at) ≥ 0. */
function keep(poly: readonly Corner[], axis: number, at: number, side: 1 | -1): Corner[] {
  return poly.flatMap((a, i): Corner[] => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const [da, db] = [side * ((a[0][axis] ?? 0) - at), side * ((b[0][axis] ?? 0) - at)];
    const out: Corner[] = da >= 0 ? [a] : [];
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      out.push([between(a[0], b[0], t), between(a[1], b[1], t), between(a[2], b[2], t)]);
    }
    return out;
  });
}

type Tri = readonly [Corner, Corner, Corner];

/** Twice a triangle's area on the plane that looks along `out`, signed. */
function area(a: Vec3, b: Vec3, c: Vec3, out: number): number {
  const [i, j] = [(out + 1) % 3, (out + 2) % 3];
  const at = (p: Vec3, k: number): number => p[k] ?? 0;
  return (
    (at(b, i) - at(a, i)) * (at(c, j) - at(a, j)) - (at(b, j) - at(a, j)) * (at(c, i) - at(a, i))
  );
}

/** The axis a face looks along, and the axis to cut it across: the way it is lower, as ribbon-uv.ts
 * lays it. (Its own normal: a coarse mesh shades with one that leans another way.) */
function lie(tri: Tri): { readonly out: number; readonly axis: number } {
  const [a, b, c] = [tri[0][0], tri[1][0], tri[2][0]];
  const n = [0, 1, 2].map((k) => Math.abs(area(a, b, c, k)));
  const out = n.indexOf(Math.max(...n));
  const [i, j] = [(out + 1) % 3, (out + 2) % 3];
  const size = (k: number): number =>
    Math.max(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0) - Math.min(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0);
  return { out, axis: size(i) < size(j) ? i : j };
}

/**
 * `m` with every triangle taller than `band` metres cut into courses no taller; of the faces `cut` says
 * no to, only the edges shared with one that is. UVs are left at 0.
 */
export function sliced(m: Mesh, band: number, cut: (n: Vec3) => boolean = () => true): Mesh {
  const read = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const tris = Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const at = (k: number): Corner => {
      const i = m.indices[t * 3 + k] ?? 0;
      return [read(m.positions, i), read(m.normals, i), read(m.colors, i)];
    };
    const tri: Tri = [at(0), at(1), at(2)];
    const { out, axis } = lie(tri);
    const v = tri.map((q) => q[0][axis] ?? 0);
    const [lo, hi] = [Math.min(...v), Math.max(...v)];
    return { tri, out, axis, lo, hi, tall: hi - lo > band && cut(tri[0][1]) };
  });
  // Every point a cut makes on an edge, by the edge's two ends in one order for both its faces.
  const key = (p: Vec3): string => p.join();
  const cuts = new Map<string, Vec3[]>();
  const edge = (a: Vec3, b: Vec3): readonly [string, Vec3, Vec3] => {
    const [p, q] = key(a) < key(b) ? [a, b] : [b, a];
    return [`${key(p)};${key(q)}`, p, q];
  };
  for (const { tri, axis, tall } of tris) {
    if (!tall) continue;
    tri.forEach((a, i) => {
      const [name, p, q] = edge(a[0], (tri[(i + 1) % 3] ?? a)[0]);
      const [from, to] = [p[axis] ?? 0, q[axis] ?? 0];
      const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
      for (let k = Math.floor(lo / band) + 1; k * band < hi; k++) {
        const at: [number, number, number] = [...between(p, q, (k * band - from) / (to - from))];
        // To the bit on its course, so that the course finds it there.
        at[axis] = k * band;
        const had = cuts.get(name) ?? [];
        // Both faces of an edge may cut it in the same places.
        if (!had.some((p) => key(p) === key(at))) cuts.set(name, [...had, at]);
      }
    });
  }
  const mb = new MeshBuilder();
  for (const { tri, out, axis, lo, hi, tall } of tris) {
    const poly = tri.flatMap((a, i): Corner[] => {
      const b = tri[(i + 1) % 3] ?? a;
      const far = (p: Vec3): number =>
        Math.max(...[0, 1, 2].map((k) => Math.abs((p[k] ?? 0) - (a[0][k] ?? 0))));
      const points = [...(cuts.get(edge(a[0], b[0])[0]) ?? [])].sort((p, q) => far(p) - far(q));
      return [
        a,
        ...points.map((p): Corner => {
          const t = far(p) / far(b[0]);
          return [p, between(a[1], b[1], t), between(a[2], b[2], t)];
        }),
      ];
    });
    // A face with nothing to cut stays, however small.
    const sliver = !tall && poly.length === 3 ? 0 : 1e-12;
    for (let k = Math.floor(lo / band); k * band < hi; k++) {
      const course = tall ? keep(keep(poly, axis, k * band, 1), axis, (k + 1) * band, -1) : poly;
      fill(mb, course, out, sliver);
      if (!tall) break;
    }
  }
  return mb.build();
}

/** A convex polygon as triangles. It may have corners on its straight edges, so not as a fan: the
 * smallest corner that has any area, more than a `sliver` (m², twice over), goes first. */
function fill(mb: MeshBuilder, poly: readonly Corner[], out: number, sliver: number): void {
  let ring = poly.map((c) => ({ c, id: mb.vertex({ p: c[0], n: c[1], uv: [0, 0], color: c[2] }) }));
  while (ring.length >= 3) {
    const round = ring.map((v, i) => ({
      before: ring[(i + ring.length - 1) % ring.length] ?? v,
      v,
      after: ring[(i + 1) % ring.length] ?? v,
    }));
    const ears = round.map(({ before, v, after }) =>
      Math.abs(area(before.c[0], v.c[0], after.c[0], out)),
    );
    const least = ears.reduce(
      (best, a, i) => (a > sliver && a < (ears[best] ?? 0) ? i : best),
      ears.indexOf(Math.max(...ears)),
    );
    const ear = round[least];
    if (!ear || (ears[least] ?? 0) <= sliver) return;
    mb.tri(ear.before.id, ear.v.id, ear.after.id);
    ring = ring.filter((v) => v !== ear.v);
  }
}
