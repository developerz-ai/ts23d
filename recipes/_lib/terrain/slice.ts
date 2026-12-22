// Large flat rock faces cut into courses one strip row high, so that `ribbonUV` can lay a fine grain on
// them: a split slab is a few polygons a metre and a half across, and a strip row stands for a third
// of a metre. The cuts lie in the face, so the form and its shading stay as they were.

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

/** `m` with every triangle taller than `band` metres cut into courses no taller. UVs are left at 0. */
export function sliced(m: Mesh, band: number): Mesh {
  const mb = new MeshBuilder();
  const read = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k): Corner => {
      const i = m.indices[t + k] ?? 0;
      return [read(m.positions, i), read(m.normals, i), read(m.colors, i)];
    });
    // Lying in the plane it looks out of, along whichever way it is lower: as ribbon-uv.ts lays it.
    const spans = [0, 1, 2].map((c) => {
      const v = tri.map((q) => q[0][c] ?? 0);
      return [Math.min(...v), Math.max(...v)] as const;
    });
    // The face's own normal: a coarse mesh shades with one that leans another way.
    const edge = (k: number, c: number): number => (tri[k]?.[0][c] ?? 0) - (tri[0]?.[0][c] ?? 0);
    const n = [0, 1, 2].map((c) => {
      const [i, j] = [(c + 1) % 3, (c + 2) % 3];
      return Math.abs(edge(1, i) * edge(2, j) - edge(1, j) * edge(2, i));
    });
    const out = n.indexOf(Math.max(...n));
    const size = (c: number): number => (spans[c]?.[1] ?? 0) - (spans[c]?.[0] ?? 0);
    const [i, j] = [(out + 1) % 3, (out + 2) % 3];
    const axis = size(i) < size(j) ? i : j;
    const [lo, hi] = spans[axis] ?? [0, 0];
    const low = hi - lo <= band;
    for (let k = Math.floor(lo / band); k * band < hi; k++) {
      const piece = low ? tri : keep(keep(tri, axis, k * band, 1), axis, (k + 1) * band, -1);
      const ids = piece.map(([p, q, c]) => mb.vertex({ p, n: q, uv: [0, 0], color: c }));
      for (let e = 1; e + 1 < ids.length; e++) mb.tri(ids[0] ?? 0, ids[e] ?? 0, ids[e + 1] ?? 0);
      if (low) break;
    }
  }
  return mb.build();
}
