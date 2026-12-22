// A closed triangle mesh as an exact signed distance field (mesh-field.ts `inside: 'parity'`):
// signs from a three-axis ray-parity vote (mesh-inside.ts), optional plugs and closed voids filled
// (a sealed mouth's cavity), then distances to the OUTER skin only — triangles with inside on
// both faces (walls of a filled void) are dropped — computed in a band and
// propagated nearest-first over the whole grid (mesh-distance.ts). Beyond the grid: the value on
// its wall plus the way out, so the field stays continuous for smooth unions. Deterministic.

import type { Field, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { band, bandInto, type NodeGrid, propagate, trianglesOf } from './mesh-distance.ts';
import { fillVoids, insideVotes } from './mesh-inside.ts';

export interface ExactOptions {
  /** Sample only inside this box (a fine field over part of a mesh; voids stay open). */
  readonly box?: readonly [Vec3, Vec3];
  /** Closed voids (and those sealed by slits under 2 cells, or by `plugs`) count as inside. */
  readonly fillVoids?: boolean;
  /** Ellipsoids counted inside before the voids fill (a plug behind a lip line seals it). */
  readonly plugs?: readonly { readonly at: Vec3; readonly r: Vec3 }[];
}

export function exactField(
  m: Mesh,
  cell: number,
  band0: number,
  o: ExactOptions,
): { field: Field; bounds: [Vec3, Vec3] } {
  const P = m.positions;
  const T = m.indices;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3] ?? 0, P[i] ?? 0);
    hi[i % 3] = Math.max(hi[i % 3] ?? 0, P[i] ?? 0);
  }
  for (let k = 0; k < 3 && o.box; k++) {
    lo[k] = Math.max(lo[k] ?? 0, o.box[0][k] ?? 0);
    hi[k] = Math.min(hi[k] ?? 0, o.box[1][k] ?? 0);
  }
  const pad = (band0 + 2) * cell;
  const origin: [number, number, number] = [
    (lo[0] ?? 0) - pad,
    (lo[1] ?? 0) - pad,
    (lo[2] ?? 0) - pad,
  ];
  const [nx, ny, nz] = [0, 1, 2].map(
    (k) => Math.ceil(((hi[k] ?? 0) + pad - (origin[k] ?? 0)) / cell) + 1,
  ) as [number, number, number];
  const g: NodeGrid = { origin, cell, n: [nx, ny, nz] };
  const reach = band0 * cell;
  const G = trianglesOf(P, T);
  const all = new Int32Array(T.length / 3).map((_, i) => i * 3);
  const votes = insideVotes(m, g);
  for (const p of o.plugs ?? []) plug(votes, g, p);
  const { val, tri } = band(G, all, g, reach);
  if (o.fillVoids && !o.box) {
    fillVoids(votes, g.n, val, cell * 2);
    dropWalls(val, tri, G, all, g, reach, (t) => separates(P, T, t, votes, g));
  }
  propagate(val, tri, g, G, dmath.hypot(nx, ny, nz) * cell);
  for (let at = 0; at < val.length; at++) val[at] = votes[at] ? -(val[at] ?? 0) : (val[at] ?? 0);
  // One [1 2 1] pass per axis: trilinear kinks between nodes read as curvature noise in the
  // skin painter's cavity and ridge tones; the blur moves the surface by a fraction of a cell.
  for (let a = 0; a < 3; a++) blur(val, g.n, a);
  const nxy = nx * ny;
  const lerp3 = (fx: number, fy: number, fz: number): number => {
    const i = Math.min(nx - 2, Math.floor(fx));
    const j = Math.min(ny - 2, Math.floor(fy));
    const k = Math.min(nz - 2, Math.floor(fz));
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
  const clamp = (f: number, n: number): number => Math.min(n - 1, Math.max(0, f));
  const field: Field = (p) => {
    const fx = (p[0] - origin[0]) / cell;
    const fy = (p[1] - origin[1]) / cell;
    const fz = (p[2] - origin[2]) / cell;
    if (fx >= 0 && fy >= 0 && fz >= 0 && fx <= nx - 1 && fy <= ny - 1 && fz <= nz - 1)
      return lerp3(fx, fy, fz);
    const out = dmath.hypot(
      Math.max(0, -fx, fx - (nx - 1)),
      Math.max(0, -fy, fy - (ny - 1)),
      Math.max(0, -fz, fz - (nz - 1)),
    );
    return lerp3(clamp(fx, nx), clamp(fy, ny), clamp(fz, nz)) + out * cell;
  };
  return {
    field,
    bounds: [
      [lo[0] ?? 0, lo[1] ?? 0, lo[2] ?? 0],
      [hi[0] ?? 0, hi[1] ?? 0, hi[2] ?? 0],
    ],
  };
}

/** Marks the nodes in the ellipsoid inside; only those of its own box can be. */
function plug(votes: Uint8Array, g: NodeGrid, p: { readonly at: Vec3; readonly r: Vec3 }): void {
  const [lo, hi] = [-1, 1].map((s) =>
    [0, 1, 2].map((k) => {
      const f = ((p.at[k] ?? 0) + s * (p.r[k] ?? 0) - (g.origin[k] ?? 0)) / g.cell;
      return Math.min((g.n[k] ?? 1) - 1, Math.max(0, s < 0 ? Math.floor(f) : Math.ceil(f)));
    }),
  );
  const [i0 = 0, j0 = 0, k0 = 0] = lo ?? [];
  const [i1 = 0, j1 = 0, k1 = 0] = hi ?? [];
  for (let k = k0; k <= k1; k++)
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (g.origin[0] + i * g.cell - p.at[0]) / p.r[0];
        const y = (g.origin[1] + j * g.cell - p.at[1]) / p.r[1];
        const z = (g.origin[2] + k * g.cell - p.at[2]) / p.r[2];
        if (dmath.pow(x, 2) + dmath.pow(y, 2) + dmath.pow(z, 2) <= 1)
          votes[(k * g.n[1] + j) * g.n[0] + i] = 1;
      }
}

/**
 * Takes the triangles `keep` refuses out of a finished band. Only the nodes they had won change
 * hands (everywhere else the nearest triangle is still there), so only those are asked again, of
 * the triangles left within reach of them.
 */
function dropWalls(
  val: Float32Array,
  tri: Int32Array,
  G: Float64Array,
  all: Int32Array,
  g: NodeGrid,
  reach: number,
  keep: (t: number) => boolean,
): void {
  const kept = Uint8Array.from(all, (t) => (keep(t) ? 1 : 0));
  if (kept.every((k) => k === 1)) return;
  const lost: number[] = [];
  for (let at = 0; at < tri.length; at++) {
    const t = tri[at] ?? -1;
    if (t < 0 || kept[t / 3]) continue;
    lost.push(at);
    val[at] = Number.POSITIVE_INFINITY;
    tri[at] = -1;
  }
  // The band runs again over a copy that is 0 (nothing is nearer) at every node not lost.
  const [val2, tri2] = [new Float32Array(val.length), new Int32Array(tri.length)];
  for (const at of lost) val2[at] = Number.POSITIVE_INFINITY;
  bandInto(
    val2,
    tri2,
    G,
    all.filter((_, i) => kept[i] === 1),
    g,
    reach,
  );
  for (const at of lost)
    if (Number.isFinite(val2[at] ?? 0)) {
      val[at] = val2[at] ?? 0;
      tri[at] = tri2[at] ?? -1;
    }
}

/** Whether triangle `t` borders the outside: a node one or two cells off either face is outside
 *  (or off the grid). Only walls of a filled void have inside all round. */
function separates(
  P: Mesh['positions'],
  T: Mesh['indices'],
  t: number,
  votes: Uint8Array,
  g: NodeGrid,
): boolean {
  const a = (T[t] ?? 0) * 3;
  const b = (T[t + 1] ?? 0) * 3;
  const c = (T[t + 2] ?? 0) * 3;
  const e1 = [0, 1, 2].map((k) => (P[b + k] ?? 0) - (P[a + k] ?? 0));
  const e2 = [0, 1, 2].map((k) => (P[c + k] ?? 0) - (P[a + k] ?? 0));
  const nrm = [
    (e1[1] ?? 0) * (e2[2] ?? 0) - (e1[2] ?? 0) * (e2[1] ?? 0),
    (e1[2] ?? 0) * (e2[0] ?? 0) - (e1[0] ?? 0) * (e2[2] ?? 0),
    (e1[0] ?? 0) * (e2[1] ?? 0) - (e1[1] ?? 0) * (e2[0] ?? 0),
  ];
  const len = dmath.hypot(nrm[0] ?? 0, nrm[1] ?? 0, nrm[2] ?? 0) || 1;
  const side = (s: number): number => {
    const ijk = [0, 1, 2].map((k) =>
      Math.round(
        ((P[a + k] ?? 0) + (P[b + k] ?? 0) + (P[c + k] ?? 0)) / 3 / g.cell +
          (s * (nrm[k] ?? 0)) / len -
          (g.origin[k] ?? 0) / g.cell,
      ),
    );
    if (ijk.some((v, k) => v < 0 || v >= (g.n[k] ?? 0))) return 0;
    return votes[((ijk[2] ?? 0) * g.n[1] + (ijk[1] ?? 0)) * g.n[0] + (ijk[0] ?? 0)] ?? 0;
  };
  return side(1) === 0 || side(-1) === 0 || side(2) === 0 || side(-2) === 0;
}

/** One [1 2 1] / 4 pass along axis `a` (the ends keep their value). */
function blur(val: Float32Array, n: readonly [number, number, number], a: number): void {
  const [nx, ny, nz] = n;
  const stride = a === 0 ? 1 : a === 1 ? nx : nx * ny;
  const len = n[a] ?? 1;
  // Runs of `stride` neighbouring lines at once (memory order), the values under them kept.
  const under = new Float32Array(stride);
  for (let base = 0; base < nx * ny * nz; base += stride * len) {
    for (let s = 0; s < stride; s++) under[s] = val[base + s] ?? 0;
    for (let t = 1; t + 1 < len; t++)
      for (let s = 0, at = base + t * stride; s < stride; s++, at++) {
        const v = val[at] ?? 0;
        val[at] = ((under[s] ?? 0) + 2 * v + (val[at + stride] ?? 0)) / 4;
        under[s] = v;
      }
  }
}
