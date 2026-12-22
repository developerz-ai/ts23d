// Point-in-solid for closed meshes, indexed and allocation-free: axis-aligned rays (+Z, +Y, +X)
// against triangles bucketed in a 2D grid perpendicular to each ray. An axis-aligned ray hitting a
// triangle is a 2D point-in-triangle test in the other two axes plus one interpolated depth.
// Majority of the three rays (short-circuited), so grazing an edge cannot flip the answer.
// Open sheets (planar decals) are never "solid"; penetration only means something vs closed parts.

import { boundsOf, dmath, type Mesh, type Vec3 } from '../core/index.ts';

type Axis = 0 | 1 | 2;

/** Column size: 20 cm for props and vehicles, growing with the mesh so a 330 m tower's long
 *  members don't land in thousands of columns each (answers never depend on the cell size). */
const cellFor = (m: Mesh): number => {
  const b = boundsOf(m);
  return Math.max(
    0.2,
    dmath.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 256,
  );
};
// A tiny fixed offset keeps the query point off shared edges/vertices of axis-aligned geometry.
const NUDGE: Vec3 = [1.37e-5, 2.91e-5, 3.73e-5];
/** The two axes across each ray. */
const OTHER = [
  [1, 2],
  [0, 2],
  [0, 1],
] as const;

/** Does the ray from (pi, pj, pk) along +axis cross the triangle at T[o..o+9)? (pi, pj) are its
 *  coordinates on axes i and j, pk the one along the ray. */
function crosses(
  T: Float32Array,
  o: number,
  i: Axis,
  j: Axis,
  axis: Axis,
  pi: number,
  pj: number,
  pk: number,
): boolean {
  const ai = T[o + i] ?? 0;
  const aj = T[o + j] ?? 0;
  const bi = T[o + 3 + i] ?? 0;
  const bj = T[o + 3 + j] ?? 0;
  const ci = T[o + 6 + i] ?? 0;
  const cj = T[o + 6 + j] ?? 0;
  const area = (bi - ai) * (cj - aj) - (bj - aj) * (ci - ai);
  if (Math.abs(area) < 1e-14) return false;
  const w0 = ((bi - pi) * (cj - pj) - (bj - pj) * (ci - pi)) / area;
  if (w0 < 0) return false;
  const w1 = ((ci - pi) * (aj - pj) - (cj - pj) * (ai - pi)) / area;
  const w2 = 1 - w0 - w1;
  if (w1 < 0 || w2 < 0) return false;
  return w0 * (T[o + axis] ?? 0) + w1 * (T[o + 3 + axis] ?? 0) + w2 * (T[o + 6 + axis] ?? 0) > pk;
}

/** Triangles by the columns they cross along one axis, as one flat list per column. */
interface Columns {
  readonly u0: number;
  readonly v0: number;
  readonly nu: number;
  readonly nv: number;
  /** Where each column's run starts in `tris` (one more entry than columns). */
  readonly start: Int32Array;
  readonly tris: Int32Array;
}

function columnsOf(T: Float32Array, axis: Axis, cell: number): Columns {
  const [i, j] = OTHER[axis];
  const n = T.length / 9;
  // Column span of each triangle: u0, u1, v0, v1.
  const span = new Float64Array(n * 4);
  let [ua, ub, va, vb] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const a = T[o + i] ?? 0;
    const b = T[o + 3 + i] ?? 0;
    const c = T[o + 6 + i] ?? 0;
    const d = T[o + j] ?? 0;
    const e = T[o + 3 + j] ?? 0;
    const f = T[o + 6 + j] ?? 0;
    const u0 = Math.floor(Math.min(a, b, c) / cell);
    const u1 = Math.floor(Math.max(a, b, c) / cell);
    const v0 = Math.floor(Math.min(d, e, f) / cell);
    const v1 = Math.floor(Math.max(d, e, f) / cell);
    // A non-finite corner puts the triangle in no column.
    if (!Number.isFinite(u0 + u1 + v0 + v1)) {
      span[t * 4 + 1] = -1;
      span[t * 4 + 3] = -1;
      continue;
    }
    span[t * 4] = u0;
    span[t * 4 + 1] = u1;
    span[t * 4 + 2] = v0;
    span[t * 4 + 3] = v1;
    ua = Math.min(ua, u0);
    ub = Math.max(ub, u1);
    va = Math.min(va, v0);
    vb = Math.max(vb, v1);
  }
  if (!(ub >= ua))
    return { u0: 0, v0: 0, nu: 0, nv: 0, start: new Int32Array(1), tris: new Int32Array(0) };
  const nu = ub - ua + 1;
  const nv = vb - va + 1;
  const start = new Int32Array(nu * nv + 1);
  const each = (visit: (column: number, t: number) => void): void => {
    for (let t = 0; t < n; t++)
      for (let u = span[t * 4] ?? 0; u <= (span[t * 4 + 1] ?? 0); u++)
        for (let v = span[t * 4 + 2] ?? 0; v <= (span[t * 4 + 3] ?? 0); v++)
          visit((u - ua) * nv + v - va, t);
  };
  each((c) => {
    start[c + 1] = (start[c + 1] ?? 0) + 1;
  });
  for (let c = 0; c < nu * nv; c++) start[c + 1] = (start[c + 1] ?? 0) + (start[c] ?? 0);
  const tris = new Int32Array(start[nu * nv] ?? 0);
  const next = start.slice();
  each((c, t) => {
    const at = next[c] ?? 0;
    tris[at] = t;
    next[c] = at + 1;
  });
  return { u0: ua, v0: va, nu, nv, start, tris };
}

export class SolidIndex {
  private readonly tri: Float32Array;
  private readonly columns: readonly [Columns, Columns, Columns];
  private readonly cell: number;

  constructor(mesh: Mesh) {
    this.cell = cellFor(mesh);
    const n = mesh.indices.length;
    const T = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = (mesh.indices[i] ?? 0) * 3;
      T[i * 3] = mesh.positions[v] ?? 0;
      T[i * 3 + 1] = mesh.positions[v + 1] ?? 0;
      T[i * 3 + 2] = mesh.positions[v + 2] ?? 0;
    }
    this.tri = T;
    this.columns = [
      columnsOf(T, 0, this.cell),
      columnsOf(T, 1, this.cell),
      columnsOf(T, 2, this.cell),
    ];
  }

  /** Odd number of crossings of the ray along +axis ⇒ inside (for that ray). */
  private parity(pi: number, pj: number, pk: number, axis: Axis): boolean {
    const c = this.columns[axis];
    const u = Math.floor(pi / this.cell) - c.u0;
    const v = Math.floor(pj / this.cell) - c.v0;
    if (!(u >= 0 && u < c.nu && v >= 0 && v < c.nv)) return false;
    const [i, j] = OTHER[axis];
    const T = this.tri;
    const end = c.start[u * c.nv + v + 1] ?? 0;
    let odd = false;
    for (let k = c.start[u * c.nv + v] ?? 0; k < end; k++)
      if (crosses(T, (c.tris[k] ?? 0) * 9, i, j, axis, pi, pj, pk)) odd = !odd;
    return odd;
  }

  inside(point: Vec3): boolean {
    return this.insideAt(point[0], point[1], point[2]);
  }

  /** `inside` without the vector. */
  insideAt(px: number, py: number, pz: number): boolean {
    const x = px + NUDGE[0];
    const y = py + NUDGE[1];
    const z = pz + NUDGE[2];
    const vz = this.parity(x, y, z, 2);
    const vy = this.parity(x, z, y, 1);
    return vz === vy ? vz : this.parity(y, z, x, 0);
  }
}

/** `SolidIndex.inside` for a triangle soup (9 floats each) too small to be worth indexing. */
export function insideSoup(T: Float32Array, px: number, py: number, pz: number): boolean {
  const x = px + NUDGE[0];
  const y = py + NUDGE[1];
  const z = pz + NUDGE[2];
  const ray = (i: Axis, j: Axis, axis: Axis, pi: number, pj: number, pk: number): boolean => {
    let odd = false;
    for (let o = 0; o < T.length; o += 9) if (crosses(T, o, i, j, axis, pi, pj, pk)) odd = !odd;
    return odd;
  };
  const vz = ray(0, 1, 2, x, y, z);
  const vy = ray(0, 2, 1, x, z, y);
  return vz === vy ? vz : ray(1, 2, 0, y, z, x);
}

/** One-off query; build a SolidIndex yourself when testing many points against one mesh. */
export const insideSolid = (p: Vec3, m: Mesh): boolean => new SolidIndex(m).inside(p);
