// Proven bounds of a sculpt node's value over a cube of space: what lets the fold leave a node out
// for every point of the cube (sculpt-prune.ts), or for the points nearer its centre
// (sculpt-fold.ts). Each bound rests on geometry, never on samples: an L-Lipschitz field moves at
// most L metres per metre from its value at the centre, a field clamped to a box is at least the
// box's distance, the ellipsoid approximation is bounded by interval arithmetic on its two gauges.
// `spanPad` covers the rounding of the shape formulas (the worst, a round cone's √(|w|² − t²) near
// its axis, errs by about 1e-8 of the coordinates).

import type { Vec3 } from '../core/index.ts';
import type { Field } from './sdf-ops.ts';

export interface Span {
  /** lo ≤ value ≤ hi everywhere in the cube. */
  lo: number;
  hi: number;
  /** near − slope · t ≤ value ≤ far + slope · t at distance t from the cube's centre. */
  near: number;
  far: number;
  slope: number;
  /** The value at the centre; NaN when it was not needed. */
  at: number;
}

export const newSpan = (): Span => ({ lo: 0, hi: 0, near: 0, far: 0, slope: 0, at: 0 });

/** Writes the bounds over the cube of half-edge `a` round `c` into `out`. */
export type SpanOf = (c: Vec3, a: number, out: Span) => void;

export const SQRT3 = Math.sqrt(3);
const PAD = 1e-6;

/** Rounding allowance at `c` for a shape whose centre and size add up to `size` metres. */
export const spanPad = (c: Vec3, a: number, size: number): number =>
  PAD * (size + a + Math.abs(c[0]) + Math.abs(c[1]) + Math.abs(c[2]));

/** Bounds of a field with |∇f| ≤ `lipschitz`, from its value at the centre. */
export const lipschitzSpan =
  (f: Field, lipschitz: number, size: number): SpanOf =>
  (c, a, out) => {
    const v = f(c);
    // A formula that overflows here (a steep superellipsoid far off) says nothing of its cube.
    if (!Number.isFinite(v)) return unbounded(c, a, out);
    const pad = spanPad(c, a, size);
    const reach = lipschitz * a * SQRT3;
    out.near = v - pad;
    out.far = v + pad;
    out.slope = lipschitz;
    out.lo = v - pad - reach;
    out.hi = v + pad + reach;
    out.at = v;
  };

/** Bounds of max(distance to the box [centre `b`, half size `h`], any field): the box alone. */
export const boxSpan =
  (b: Vec3, h: Vec3, mirror: boolean, size: number): SpanOf =>
  (c, a, out) => {
    const qx = Math.abs(c[0] - b[0]) - h[0];
    const qz = Math.abs(c[2] - b[2]) - h[2];
    let qy = Math.abs(c[1] - b[1]) - h[1];
    if (mirror) qy = Math.min(qy, Math.abs(c[1] + b[1]) - h[1]);
    const pad = spanPad(c, a, size);
    out.near = boxDistance(qx, qy, qz) - pad;
    out.lo = boxDistance(qx - a, qy - a, qz - a) - pad;
    out.slope = 1;
    out.far = Number.POSITIVE_INFINITY;
    out.hi = Number.POSITIVE_INFINITY;
    out.at = Number.NaN;
  };

/** Signed distance to a box from q = |offset| − half size per axis. */
export function boxDistance(qx: number, qy: number, qz: number): number {
  const mx = Math.max(qx, 0);
  const my = Math.max(qy, 0);
  const mz = Math.max(qz, 0);
  return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0);
}

/** Bounds of the distance to a sphere (and its mirror copy) less its radius: from below only. */
export const sphereSpan =
  (s: Vec3, r: number, mirror: boolean, size: number): SpanOf =>
  (c, a, out) => {
    const dx = c[0] - s[0];
    const dz = c[2] - s[2];
    const dy = mirror ? Math.min(Math.abs(c[1] - s[1]), Math.abs(c[1] + s[1])) : c[1] - s[1];
    out.near = Math.sqrt(dx * dx + dy * dy + dz * dz) - r - spanPad(c, a, size);
    out.lo = out.near - a * SQRT3;
    out.slope = 1;
    out.far = Number.POSITIVE_INFINITY;
    out.hi = Number.POSITIVE_INFINITY;
    out.at = Number.NaN;
  };

/** No bound at all: the node is always folded. */
export const unbounded: SpanOf = (_c, _a, out) => {
  out.near = Number.NEGATIVE_INFINITY;
  out.lo = Number.NEGATIVE_INFINITY;
  out.slope = 0;
  out.far = Number.POSITIVE_INFINITY;
  out.hi = Number.POSITIVE_INFINITY;
  out.at = Number.NaN;
};

/**
 * `shapes.ellipsoid` over the box of half extents (ex, ey, ez) round the local point (x, y, z):
 * k0 · (k0 − 1) / k1 with k0 = |p / r| and k1 = |p / r²|. Both gauges grow with each |coordinate|,
 * so the box's nearest and farthest corners bound them, and r_min ≤ k0 / k1 ≤ r_max always.
 */
export function ellipsoidSpan(
  [x, y, z]: Vec3,
  [ex, ey, ez]: Vec3,
  [rx, ry, rz]: Vec3,
  pad: number,
  out: Span,
): void {
  const nx = Math.max(Math.abs(x) - ex, 0) / rx;
  const ny = Math.max(Math.abs(y) - ey, 0) / ry;
  const nz = Math.max(Math.abs(z) - ez, 0) / rz;
  const fx = (Math.abs(x) + ex) / rx;
  const fy = (Math.abs(y) + ey) / ry;
  const fz = (Math.abs(z) + ez) / rz;
  const k0 = Math.sqrt(nx * nx + ny * ny + nz * nz);
  const k0far = Math.sqrt(fx * fx + fy * fy + fz * fz);
  const k1 = Math.sqrt((nx / rx) * (nx / rx) + (ny / ry) * (ny / ry) + (nz / rz) * (nz / rz));
  const k1far = Math.sqrt((fx / rx) * (fx / rx) + (fy / ry) * (fy / ry) + (fz / rz) * (fz / rz));
  const least = Math.max(Math.min(rx, ry, rz), k0 / k1far);
  const widest = Math.max(rx, ry, rz);
  const most = k1 > 0 ? Math.min(widest, k0far / k1) : widest;
  out.lo = (k0 - 1) * (k0 >= 1 ? least : most) - pad;
  out.hi = (k0far - 1) * (k0far >= 1 ? most : least) + pad;
  out.near = out.lo;
  out.far = out.hi;
  out.slope = 0;
}
