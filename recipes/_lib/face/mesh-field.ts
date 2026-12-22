// A triangle mesh as a signed distance field, so SDF tools can work on the warped face: the hair
// and beard masses sculpt against the scalp, and LOD2 re-meshes the skin at a coarse cell like
// the sculpted busts do. Exact distance (closest point on the nearest triangle, signed by the
// interpolated vertex normal) in a band of grid nodes round the surface; beyond it ±band, with
// the sign from a flood fill of the outside. Trilinear between nodes. Deterministic.
// `inside: 'parity'` hands over to mesh-exact.ts (vote signs, filled voids, propagated distances).

import type { Field, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { band as bandOf, closest, type NodeGrid, trianglesOf, W } from './mesh-distance.ts';
import { type ExactOptions, exactField } from './mesh-exact.ts';

export interface MeshField {
  readonly field: Field;
  /** Colour of the surface nearest `p` (vertex colours of the closest triangle). */
  readonly colorAt: (p: Vec3) => Vec3;
  readonly bounds: readonly [Vec3, Vec3];
  /** The largest jump of the field, metres: past the edge of an open mesh inside meets outside with
   *  nothing between, one band's reach on either side. */
  readonly jump: number;
}

export function meshField(
  m: Mesh,
  cell: number,
  band = 3,
  opts: ExactOptions & { readonly inside?: 'flood' | 'parity' } = {},
): MeshField {
  if (opts.inside === 'parity')
    return {
      ...exactField(m, cell, band, opts),
      colorAt: () => [0.5, 0.5, 0.5],
      jump: 2 * band * cell,
    };
  const P = m.positions;
  const T = m.indices;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3] ?? 0, P[i] ?? 0);
    hi[i % 3] = Math.max(hi[i % 3] ?? 0, P[i] ?? 0);
  }
  const pad = (band + 2) * cell;
  const [ox = 0, oy = 0, oz = 0] = lo.map((v) => v - pad);
  const n = hi.map((v, k) => Math.ceil((v + pad - ([ox, oy, oz][k] ?? 0)) / cell) + 1);
  const [nx = 1, ny = 1, nz = 1] = n;
  const nxy = nx * ny;
  const reach = band * cell;
  const g: NodeGrid = { origin: [ox, oy, oz], cell, n: [nx, ny, nz] };
  const all = new Int32Array(T.length / 3).map((_, i) => i * 3);
  const { val, tri } = bandOf(trianglesOf(P, T), all, g, reach);
  sign(val, tri, m, g);
  // Outside by flood fill from the grid's boundary through nodes off the band; the rest inside.
  const outside = new Uint8Array(nx * ny * nz);
  const stack: number[] = [];
  const seed = (at: number): void => {
    if (outside[at] || (tri[at] ?? 0) >= 0) return;
    outside[at] = 1;
    stack.push(at);
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1)
          seed((k * ny + j) * nx + i);
  while (stack.length > 0) {
    const at = stack.pop() ?? 0;
    const k = Math.floor(at / nxy);
    const j = Math.floor((at - k * nxy) / nx);
    const i = at - k * nxy - j * nx;
    if (i > 0) seed(at - 1);
    if (i < nx - 1) seed(at + 1);
    if (j > 0) seed(at - nx);
    if (j < ny - 1) seed(at + nx);
    if (k > 0) seed(at - nx * ny);
    if (k < nz - 1) seed(at + nx * ny);
  }
  // Off the band: breadth-first steps from the band give a distance that keeps growing (a
  // chamfer bound), so offsets thicker than the band still see "outside" far from the skin.
  const queue = new Int32Array(val.length);
  let head = 0;
  let tail = 0;
  const steps = new Int32Array(val.length).fill(-1);
  for (let at = 0; at < val.length; at++)
    if ((tri[at] ?? 0) >= 0) {
      steps[at] = 0;
      queue[tail++] = at;
    }
  while (head < tail) {
    const at = queue[head++] ?? 0;
    const far = (steps[at] ?? 0) + 1;
    const k = Math.floor(at / nxy);
    const j = Math.floor((at - k * nxy) / nx);
    const i = at - k * nxy - j * nx;
    for (let e = 0; e < 6; e++) {
      const c = e < 2 ? i : e < 4 ? j : k;
      const end = e < 2 ? nx - 1 : e < 4 ? ny - 1 : nz - 1;
      if ((e & 1) === 0 ? c === 0 : c === end) continue;
      const s = e < 2 ? 1 : e < 4 ? nx : nxy;
      const b = (e & 1) === 0 ? at - s : at + s;
      if ((steps[b] ?? 0) >= 0) continue;
      steps[b] = far;
      queue[tail++] = b;
    }
  }
  for (let at = 0; at < val.length; at++)
    if ((tri[at] ?? 0) < 0) {
      const d = reach + Math.max(0, (steps[at] ?? 0) - 1) * cell * 0.7;
      val[at] = outside[at] ? d : -d;
    }
  const field: Field = (p) => {
    const fx = (p[0] - ox) / cell;
    const fy = (p[1] - oy) / cell;
    const fz = (p[2] - oz) / cell;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) {
      // Beyond the grid: the band reach plus the distance to the grid box.
      const ox2 = Math.max(0, -fx, fx - (nx - 1));
      const oy2 = Math.max(0, -fy, fy - (ny - 1));
      const oz2 = Math.max(0, -fz, fz - (nz - 1));
      return reach + (band + 2) * cell * 0.7 + dmath.hypot(ox2, oy2, oz2) * cell;
    }
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    const tx = fx - i;
    const ty = fy - j;
    const tz = fz - k;
    const a = (k * ny + j) * nx + i;
    const v000 = val[a] ?? 0;
    const v010 = val[a + nx] ?? 0;
    const v001 = val[a + nxy] ?? 0;
    const v011 = val[a + nxy + nx] ?? 0;
    const x00 = v000 + ((val[a + 1] ?? 0) - v000) * tx;
    const x10 = v010 + ((val[a + nx + 1] ?? 0) - v010) * tx;
    const x01 = v001 + ((val[a + nxy + 1] ?? 0) - v001) * tx;
    const x11 = v011 + ((val[a + nxy + nx + 1] ?? 0) - v011) * tx;
    const y0 = x00 + (x10 - x00) * ty;
    const y1 = x01 + (x11 - x01) * ty;
    return y0 + (y1 - y0) * tz;
  };
  const C = m.colors;
  const colorAt = (p: Vec3): Vec3 => {
    const i = Math.round((p[0] - ox) / cell);
    const j = Math.round((p[1] - oy) / cell);
    const k = Math.round((p[2] - oz) / cell);
    const t =
      i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz
        ? (tri[(k * ny + j) * nx + i] ?? -1)
        : -1;
    if (t < 0) return [C[0] ?? 0.5, C[1] ?? 0.5, C[2] ?? 0.5];
    const out: [number, number, number] = [0, 0, 0];
    for (let e = 0; e < 3; e++) {
      const v = T[t + e] ?? 0;
      for (let d = 0; d < 3; d++) out[d] = (out[d] ?? 0) + (C[v * 3 + d] ?? 0) / 3;
    }
    return out;
  };
  return {
    field,
    colorAt,
    jump: 2 * reach,
    bounds: [
      [lo[0] ?? 0, lo[1] ?? 0, lo[2] ?? 0],
      [hi[0] ?? 0, hi[1] ?? 0, hi[2] ?? 0],
    ],
  };
}

/** Signs a band: negative where the way from the closest point runs against the vertex normals
 *  there (interpolated). */
function sign(val: Float32Array, tri: Int32Array, m: Mesh, g: NodeGrid): void {
  const { positions: P, normals: N, indices: T } = m;
  const [nx, ny] = g.n;
  for (let at = 0; at < val.length; at++) {
    const t = tri[at] ?? -1;
    if (t < 0) continue;
    const ia = (T[t] ?? 0) * 3;
    const ib = (T[t + 1] ?? 0) * 3;
    const ic = (T[t + 2] ?? 0) * 3;
    const p = [
      g.origin[0] + (at % nx) * g.cell,
      g.origin[1] + (Math.floor(at / nx) % ny) * g.cell,
      g.origin[2] + Math.floor(at / (nx * ny)) * g.cell,
    ];
    closest(
      p[0] ?? 0,
      p[1] ?? 0,
      p[2] ?? 0,
      P[ia] ?? 0,
      P[ia + 1] ?? 0,
      P[ia + 2] ?? 0,
      P[ib] ?? 0,
      P[ib + 1] ?? 0,
      P[ib + 2] ?? 0,
      P[ic] ?? 0,
      P[ic + 1] ?? 0,
      P[ic + 2] ?? 0,
    );
    const [u = 0, v = 0, w = 0] = W;
    let along = 0;
    for (let c = 0; c < 3; c++) {
      const q = u * (P[ia + c] ?? 0) + v * (P[ib + c] ?? 0) + w * (P[ic + c] ?? 0);
      const s = u * (N[ia + c] ?? 0) + v * (N[ib + c] ?? 0) + w * (N[ic + c] ?? 0);
      along += ((p[c] ?? 0) - q) * s;
    }
    if (along < 0) val[at] = -(val[at] ?? 0);
  }
}
