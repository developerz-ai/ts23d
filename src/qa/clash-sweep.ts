// Swept volume of a spinning part for the clashes gate: the solid of revolution (exact largest
// radius per 1 cm axial slab) a wheel, axle or rotor fills over a full turn. Also the shared axis
// frame, Volume shape and the thin-body shave; hinged parts (sways) sweep only their sector in clash-sector.ts.

import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { CLASH_EPS } from './types.ts';

/** A swept volume plus its conservative world AABB, so far-away parts and samples skip the test.
 *  `band`, when set, bounds it along one direction: every inside point has lo < p·dir < hi. A
 *  thin band (a rotor's disc, a door's slide) is where the static parts get extra section samples. */
export interface Volume {
  readonly inside: (x: number, y: number, z: number) => boolean;
  /** When set, `inside` answers only for points shown to it first (xyz after xyz). */
  readonly expect?: (points: Float64Array) => void;
  readonly min: Vec3;
  readonly max: Vec3;
  readonly band?: { readonly dir: Vec3; readonly lo: number; readonly hi: number };
}

/** Part of a body span the swept surface gives up as tolerance: CLASH_EPS, but never more than a
 *  quarter of the span, so a 2 cm blade keeps a 1 cm core instead of shaving itself to nothing. */
const SHAVE_FRAC = 0.25;
export const shave = (span: number): number => Math.min(CLASH_EPS, Math.max(0, span) * SHAVE_FRAC);

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** World points seen from a rotation axis: how far along it, and where in the plane across it. */
export class AxisFrame {
  /** Unit axis, and two unit vectors spanning the plane of rotation (right-handed). */
  readonly u: Vec3;
  private readonly e1: Vec3;
  private readonly e2: Vec3;
  private readonly pivot: Vec3;

  constructor(pivot: Vec3, axis: Vec3) {
    const len = dmath.norm(axis) || 1;
    const u: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
    const ref: Vec3 = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const dr = dot(ref, u);
    const e1: Vec3 = [ref[0] - dr * u[0], ref[1] - dr * u[1], ref[2] - dr * u[2]];
    const l1 = dmath.norm(e1) || 1;
    this.pivot = pivot;
    this.u = u;
    this.e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
    this.e2 = [
      u[1] * this.e1[2] - u[2] * this.e1[1],
      u[2] * this.e1[0] - u[0] * this.e1[2],
      u[0] * this.e1[1] - u[1] * this.e1[0],
    ];
  }

  private on(e: Vec3, x: number, y: number, z: number): number {
    const o = this.pivot;
    return (x - o[0]) * e[0] + (y - o[1]) * e[1] + (z - o[2]) * e[2];
  }
  along(x: number, y: number, z: number): number {
    return this.on(this.u, x, y, z);
  }
  across(x: number, y: number, z: number): number {
    return this.on(this.e1, x, y, z);
  }
  up(x: number, y: number, z: number): number {
    return this.on(this.e2, x, y, z);
  }
  /** Distance from the axis. */
  radius(x: number, y: number, z: number): number {
    return dmath.hypot(this.across(x, y, z), this.up(x, y, z));
  }
}

/** Slab width along the axis (m): a flange 3 cm beside a feed pipe resolves; capped in count. */
const SLAB = 0.01;
const MAX_SLABS = 4096;

/**
 * Solid of revolution `mesh` sweeps spinning a full turn about `axis` through `pivot`: per axial
 * slab, the largest radius the surface reaches inside it. Exact, not sampled: distance from the
 * axis is convex, so over a triangle clipped to a slab it peaks at a corner of the clipped
 * polygon, i.e. a triangle vertex or an edge crossing a slab plane. A thin rotor blade fills
 * every slab it crosses; two wheels with no axle mesh between them sweep two discs, not a drum.
 */
export function spinVolume(mesh: Mesh, pivot: Vec3, axis: Vec3): Volume {
  const frame = new AxisFrame(pivot, axis);
  const P = mesh.positions;
  const I = mesh.indices;
  const point = (i: number): Vec3 => [P[3 * i] ?? 0, P[3 * i + 1] ?? 0, P[3 * i + 2] ?? 0];
  const nv = P.length / 3;
  const A = new Float64Array(nv);
  const R = new Float64Array(nv);
  for (let i = 0; i < nv; i++) {
    const [x, y, z] = point(i);
    A[i] = frame.along(x, y, z);
    R[i] = frame.radius(x, y, z);
  }
  let lo = Infinity;
  let hi = -Infinity;
  let rMax = 0;
  for (const i of I) {
    const a = A[i] ?? 0;
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    if ((R[i] ?? 0) > rMax) rMax = R[i] ?? 0;
  }
  const span = Math.max(hi - lo, 1e-6);
  const count = Math.min(MAX_SLABS, Math.max(1, Math.ceil(span / SLAB)));
  const width = span / count;
  const slab = (a: number): number =>
    Math.min(count - 1, Math.max(0, Math.floor((a - lo) / width)));
  const sliceMax = new Float64Array(count).fill(-1);
  const put = (s: number, r: number): void => {
    if (s >= 0 && s < count && r > (sliceMax[s] ?? -1)) sliceMax[s] = r;
  };
  for (let t = 0; t < I.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const p = I[t + k] ?? 0;
      const q = I[t + ((k + 1) % 3)] ?? 0;
      put(slab(A[p] ?? 0), R[p] ?? 0);
      const [ap, aq] = [A[p] ?? 0, A[q] ?? 0];
      const [s0, s1] = [slab(Math.min(ap, aq)), slab(Math.max(ap, aq))];
      if (s0 === s1) continue;
      const [pp, pq] = [point(p), point(q)];
      // The edge crosses the planes between slabs s0 … s1: each crossing bounds both neighbours.
      for (let b = s0 + 1; b <= s1; b++) {
        const f = (lo + b * width - ap) / (aq - ap);
        const r = frame.radius(
          pp[0] + (pq[0] - pp[0]) * f,
          pp[1] + (pq[1] - pp[1]) * f,
          pp[2] + (pq[2] - pp[2]) * f,
        );
        put(b - 1, r);
        put(b, r);
      }
    }
  }
  const reach = rMax + Math.max(Math.abs(lo), Math.abs(hi));
  const ea = shave(hi - lo);
  const at = dot(pivot, frame.u);
  return {
    min: [pivot[0] - reach, pivot[1] - reach, pivot[2] - reach],
    max: [pivot[0] + reach, pivot[1] + reach, pivot[2] + reach],
    band: { dir: frame.u, lo: at + lo + ea, hi: at + hi - ea },
    inside: (x, y, z) => {
      const a = frame.along(x, y, z);
      if (a < lo + ea || a > hi - ea) return false;
      return frame.radius(x, y, z) < (sliceMax[slab(a)] ?? -1) - CLASH_EPS;
    },
  };
}
