// Distances from grid nodes to a triangle mesh for mesh-field.ts and mesh-exact.ts: the exact
// closest point on one triangle (Ericson, Real-Time Collision Detection 5.1.5), the band of nodes
// round the surface, and its propagation to the whole grid — each node takes the nearest of its
// neighbours' closest triangles, re-queued while it improves — so every node holds a
// near-Euclidean distance (exact for the triangle it settles on), not a chamfer step count.
// These loops run tens of millions of times per head: a triangle is asked for its distance only
// where its bounding sphere could beat what the node already holds.

import type { Mesh } from '@developerz.ai/ts23d';

/** A regular grid of nodes: node (i, j, k) stands at origin + cell · (i, j, k), x fastest. */
export interface NodeGrid {
  readonly origin: readonly [number, number, number];
  readonly cell: number;
  readonly n: readonly [number, number, number];
}

/** Barycentric weights of the closest point, written by `closest` (no allocation per call). */
export const W = new Float64Array(3);

/** Closest point on triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5), as
 *  barycentric weights in W. Coordinates are passed as scalars: this runs millions of times. */
export function closest(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): void {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  W[0] = 1;
  W[1] = 0;
  W[2] = 0;
  if (d1 <= 0 && d2 <= 0) return;
  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    W[0] = 0;
    W[1] = 1;
    return;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    W[0] = 1 - v;
    W[1] = v;
    return;
  }
  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    W[0] = 0;
    W[2] = 1;
    return;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    W[0] = 1 - w;
    W[2] = w;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    W[0] = 0;
    W[1] = 1 - w;
    W[2] = w;
    return;
  }
  const den = 1 / (va + vb + vc);
  W[1] = vb * den;
  W[2] = vc * den;
  W[0] = 1 - W[1] - W[2];
}

/** Per triangle: its corners (0–8), centre (9–11), bounding radius (12), unit normal (13–15; 0 for
 *  a sliver too thin to have a sure one) and the normal's offset (16). */
const STRIDE = 17;

/** The mesh's triangles unpacked once, so a distance reads one run of doubles. */
export function trianglesOf(P: Mesh['positions'], T: Mesh['indices']): Float64Array {
  const out = new Float64Array((T.length / 3) * STRIDE);
  for (let t = 0, o = 0; t < T.length; t += 3, o += STRIDE) {
    let r2 = 0;
    for (let k = 0; k < 3; k++) {
      const a = P[(T[t] ?? 0) * 3 + k] ?? 0;
      const b = P[(T[t + 1] ?? 0) * 3 + k] ?? 0;
      const c = P[(T[t + 2] ?? 0) * 3 + k] ?? 0;
      out[o + k] = a;
      out[o + 3 + k] = b;
      out[o + 6 + k] = c;
      out[o + 9 + k] = (a + b + c) / 3;
    }
    for (let e = 0; e < 9; e += 3) {
      const x = (out[o + e] ?? 0) - (out[o + 9] ?? 0);
      const y = (out[o + e + 1] ?? 0) - (out[o + 10] ?? 0);
      const z = (out[o + e + 2] ?? 0) - (out[o + 11] ?? 0);
      r2 = Math.max(r2, x * x + y * y + z * z);
    }
    out[o + 12] = Math.sqrt(r2);
    const e = (a: number, k: number): number => (out[o + a + k] ?? 0) - (out[o + k] ?? 0);
    const nx = e(3, 1) * e(6, 2) - e(3, 2) * e(6, 1);
    const ny = e(3, 2) * e(6, 0) - e(3, 0) * e(6, 2);
    const nz = e(3, 0) * e(6, 1) - e(3, 1) * e(6, 0);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len <= r2 * 1e-6) continue;
    out[o + 13] = nx / len;
    out[o + 14] = ny / len;
    out[o + 15] = nz / len;
    out[o + 16] = (nx * (out[o] ?? 0) + ny * (out[o + 1] ?? 0) + nz * (out[o + 2] ?? 0)) / len;
  }
  return out;
}

/** Distance from (px, py, pz) to the triangle at `o` of `trianglesOf`: `closest` without W. */
function dist(G: Float64Array, o: number, px: number, py: number, pz: number): number {
  const ax = G[o] ?? 0;
  const ay = G[o + 1] ?? 0;
  const az = G[o + 2] ?? 0;
  const bx = G[o + 3] ?? 0;
  const by = G[o + 4] ?? 0;
  const bz = G[o + 5] ?? 0;
  const cx = G[o + 6] ?? 0;
  const cy = G[o + 7] ?? 0;
  const cz = G[o + 8] ?? 0;
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return Math.sqrt(apx * apx + apy * apy + apz * apz);
  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return Math.sqrt(bpx * bpx + bpy * bpy + bpz * bpz);
  const vc = d1 * d4 - d3 * d2;
  let u = 0;
  let v = 0;
  let w = 0;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    v = d1 / (d1 - d3);
    u = 1 - v;
  } else {
    const cpx = px - cx;
    const cpy = py - cy;
    const cpz = pz - cz;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return Math.sqrt(cpx * cpx + cpy * cpy + cpz * cpz);
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      w = d2 / (d2 - d6);
      u = 1 - w;
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den;
      w = vc * den;
      u = 1 - v - w;
    }
  }
  const dx = px - (u * ax + v * bx + w * cx);
  const dy = py - (u * ay + v * by + w * cy);
  const dz = pz - (u * az + v * bz + w * cz);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Distance from (px, py, pz) to triangle t (first-index offset) of the mesh. */
export function distTo(
  P: Mesh['positions'],
  T: Mesh['indices'],
  t: number,
  px: number,
  py: number,
  pz: number,
): number {
  for (let e = 0; e < 3; e++) {
    const v = (T[t + e] ?? 0) * 3;
    for (let k = 0; k < 3; k++) ONE[e * 3 + k] = P[v + k] ?? 0;
  }
  return dist(ONE, 0, px, py, pz);
}
const ONE = new Float64Array(9);

/** Slack on a bounding-sphere test, metres: far over its rounding, far under any distance. */
const EPS = 1e-9;

/**
 * Fills every node of `val` (unsigned distances, +Infinity off the band) within `cutoff` metres of
 * the mesh with the distance to the nearest triangle among its neighbours' (`tri`: the closest
 * triangle per node, -1 off the band), nearest first (a bucket queue, each node settled once);
 * nodes farther than `cutoff` get `cutoff`, a lower bound.
 */
export function propagate(
  val: Float32Array,
  tri: Int32Array,
  g: NodeGrid,
  G: Float64Array,
  cutoff: number,
): void {
  const [nx, ny, nz] = g.n;
  const [ox, oy, oz] = g.origin;
  const h = g.cell;
  const nxy = nx * ny;
  const size = nxy * nz;
  const step = h * 0.25;
  const buckets: number[][] = Array.from({ length: Math.ceil(cutoff / step) + 1 }, () => []);
  // 0 open · 1 settled · 2 open, and its band distance sits on a bucket's edge (see `visit`).
  const state = new Uint8Array(size);
  const push = (at: number, d: number): void => {
    if (d < cutoff) buckets[Math.floor(d / step)]?.push(at);
  };
  for (let at = 0; at < size; at++)
    if ((tri[at] ?? -1) >= 0) {
      const d = val[at] ?? 0;
      push(at, d);
      if (Math.floor((d * (1 - 1e-6)) / step) !== Math.floor((d * (1 + 1e-6)) / step))
        state[at] = 2;
    }
  const visit = (b: number, t: number, bi: number, bj: number, bk: number): void => {
    const s = state[b] ?? 0;
    // A node that already holds this triangle keeps its distance; it could only be queued again
    // into the same bucket, unless the band's rounding to a float had moved it over the edge.
    if (s === 1 || (s === 0 && tri[b] === t)) return;
    const d = dist(G, (t / 3) * STRIDE, ox + bi * h, oy + bj * h, oz + bk * h);
    if (d < (val[b] ?? Infinity) - EPS) {
      val[b] = d;
      tri[b] = t;
      state[b] = 0;
      push(b, d);
    }
  };
  for (const bucket of buckets) {
    for (let q = 0; q < bucket.length; q++) {
      const at = bucket[q] ?? 0;
      if (state[at] === 1) continue;
      state[at] = 1;
      const t = tri[at] ?? -1;
      const k = Math.floor(at / nxy);
      const row = at - k * nxy;
      const j = Math.floor(row / nx);
      const i = row - j * nx;
      if (i > 0) visit(at - 1, t, i - 1, j, k);
      if (i < nx - 1) visit(at + 1, t, i + 1, j, k);
      if (j > 0) visit(at - nx, t, i, j - 1, k);
      if (j < ny - 1) visit(at + nx, t, i, j + 1, k);
      if (k > 0) visit(at - nxy, t, i, j, k - 1);
      if (k < nz - 1) visit(at + nxy, t, i, j, k + 1);
    }
    bucket.length = 0;
  }
  for (let at = 0; at < size; at++) if (!((val[at] ?? Infinity) < cutoff)) val[at] = cutoff;
}

/**
 * Unsigned distance and closest triangle for every node within `reach` of the triangles listed in
 * `tris` (first-index offsets into the mesh's indices, `G` from `trianglesOf`); other nodes stay
 * +Infinity / -1. A triangle takes a node it is nearer to than the distance stored there, which is
 * rounded to a float: of two equally near the first listed stays, unless its distance rounded up.
 */
export function band(
  G: Float64Array,
  tris: Int32Array,
  g: NodeGrid,
  reach: number,
): { val: Float32Array; tri: Int32Array } {
  const [nx, ny, nz] = g.n;
  const val = new Float32Array(nx * ny * nz).fill(Number.POSITIVE_INFINITY);
  const tri = new Int32Array(nx * ny * nz).fill(-1);
  bandInto(val, tri, G, tris, g, reach);
  return { val, tri };
}

/** `band` over nodes already begun: each triangle of `tris` takes the nodes it is nearer to. */
export function bandInto(
  val: Float32Array,
  tri: Int32Array,
  G: Float64Array,
  tris: Int32Array,
  g: NodeGrid,
  reach: number,
): void {
  const [nx, ny, nz] = g.n;
  const [ox, oy, oz] = g.origin;
  const h = g.cell;
  // The node range of [lo, hi] along an axis of the grid, `m` nodes from `at`.
  const from = (lo: number, at: number): number => Math.max(0, Math.ceil((lo - at) / h));
  const to = (hi: number, at: number, m: number): number =>
    Math.min(m - 1, Math.floor((hi - at) / h));
  const wide = reach + EPS;
  for (let n = 0; n < tris.length; n++) {
    const t = tris[n] ?? 0;
    const o = (t / 3) * STRIDE;
    const mx = G[o + 9] ?? 0;
    const my = G[o + 10] ?? 0;
    const mz = G[o + 11] ?? 0;
    const r = (G[o + 12] ?? 0) + EPS;
    const ux = G[o + 13] ?? 0;
    const uy = G[o + 14] ?? 0;
    const uz = G[o + 15] ?? 0;
    const off = G[o + 16] ?? 0;
    const lo = (k: number): number =>
      Math.min(G[o + k] ?? 0, G[o + 3 + k] ?? 0, G[o + 6 + k] ?? 0) - wide;
    const hi = (k: number): number =>
      Math.max(G[o + k] ?? 0, G[o + 3 + k] ?? 0, G[o + 6 + k] ?? 0) + wide;
    const i0 = from(lo(0), ox);
    const i1 = to(hi(0), ox, nx);
    const j0 = from(lo(1), oy);
    const j1 = to(hi(1), oy, ny);
    const k1 = to(hi(2), oz, nz);
    for (let k = from(lo(2), oz); k <= k1; k++) {
      const pz = oz + k * h;
      const z2 = (pz - mz) * (pz - mz);
      for (let j = j0; j <= j1; j++) {
        const py = oy + j * h;
        const yz2 = z2 + (py - my) * (py - my);
        const yzu = py * uy + pz * uz - off;
        const row = (k * ny + j) * nx;
        for (let i = i0; i <= i1; i++) {
          const px = ox + i * h;
          const held = val[row + i] ?? 0;
          // Nothing of the triangle is nearer than its plane, or than its bounding sphere.
          const lim = Math.min(held, reach);
          if (Math.abs(yzu + px * ux) > lim + EPS) continue;
          if (yz2 + (px - mx) * (px - mx) > (lim + r) * (lim + r)) continue;
          const d = dist(G, o, px, py, pz);
          if (d <= reach && d < held) {
            val[row + i] = d;
            tri[row + i] = t;
          }
        }
      }
    }
  }
}
