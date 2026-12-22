// One sculpt shape as a row of numbers and the function that reads it. Every shape edit goes
// through this one function, so the engine compiles it into the fold; a closure per edit is a call
// it cannot see through, and costs twice as much per evaluation. Scalar maths, no allocation.

import { shapes } from './sdf-ops.ts';

export const SHAPE = {
  sphere: 0,
  ellipsoid: 1,
  roundBox: 2,
  cone: 3,
  superellipsoid: 4,
  torus: 5,
  roundCone: 6,
  capsule: 7,
} as const;

export interface Solid {
  /** A SHAPE. */
  readonly kind: number;
  /** Rotated: the matrix applies (skipping an identity changes no bits). */
  readonly turned: boolean;
  /** Also mirrored across y = 0. */
  readonly mirror: boolean;
  /** The bounding sphere bounds the value inside it as well (every exact distance). */
  readonly inside: boolean;
  /**
   * 0–2 position · 3–11 rotation, row-major · 12–15 the shape's own sizes (sculpt-shape.ts) ·
   * 16–18 axis to the far end, 19 its length, 20–22 its direction · 23–26 bounding sphere, 27 how
   * the value outside it compares with the distance to it.
   */
  readonly n: Float64Array;
}

/** One copy of the shape at (px, py, pz). */
function copyAt(s: Solid, px: number, py: number, pz: number): number {
  const n = s.n;
  const wx = px - (n[0] ?? 0);
  const wy = py - (n[1] ?? 0);
  const wz = pz - (n[2] ?? 0);
  const a = n[12] ?? 0;
  const b = n[13] ?? 0;
  if (s.kind === SHAPE.roundCone) {
    // In world space along the axis: axial t, radial distance q.
    const t = wx * (n[20] ?? 0) + wy * (n[21] ?? 0) + wz * (n[22] ?? 0);
    const q = Math.sqrt(Math.max(0, wx * wx + wy * wy + wz * wz - t * t));
    return shapes.roundCone(q, 0, t, a, b, n[19] ?? 0);
  }
  if (s.kind === SHAPE.capsule) {
    const dx = n[16] ?? 0;
    const dy = n[17] ?? 0;
    const dz = n[18] ?? 0;
    const len = n[19] ?? 0;
    const t = len > 0 ? Math.min(1, Math.max(0, (wx * dx + wy * dy + wz * dz) / (len * len))) : 0;
    const qx = wx - dx * t;
    const qy = wy - dy * t;
    const qz = wz - dz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - a;
  }
  let x = wx;
  let y = wy;
  let z = wz;
  if (s.turned) {
    // Local = Rᵀ (p − at).
    x = (n[3] ?? 0) * wx + (n[6] ?? 0) * wy + (n[9] ?? 0) * wz;
    y = (n[4] ?? 0) * wx + (n[7] ?? 0) * wy + (n[10] ?? 0) * wz;
    z = (n[5] ?? 0) * wx + (n[8] ?? 0) * wy + (n[11] ?? 0) * wz;
  }
  const c = n[14] ?? 0;
  switch (s.kind) {
    case SHAPE.sphere:
      return shapes.sphere(x, y, z, a);
    case SHAPE.ellipsoid:
      return shapes.ellipsoid(x, y, z, a, b, c);
    case SHAPE.roundBox:
      return shapes.roundBox(x, y, z, a, b, c, n[15] ?? 0);
    case SHAPE.cone:
      return shapes.cone(x, y, z, a, b, c);
    case SHAPE.superellipsoid:
      return shapes.superellipsoid(x, y, z, a, b, c, n[15] ?? 0);
    default:
      return shapes.torus(x, y, z, a, b);
  }
}

/** The shape's value at (x, y, z): with `mirror`, the least of it and its copy across y = 0. */
export function solidAt(s: Solid, x: number, y: number, z: number): number {
  if (!s.mirror) return copyAt(s, x, y, z);
  // The nearer copy first; the other only if its bound could undercut it (min is order-free, so
  // this is exact).
  const n = s.n;
  const dx = x - (n[23] ?? 0);
  const dy = y - (n[24] ?? 0);
  const ey = y + (n[24] ?? 0);
  const dz = z - (n[25] ?? 0);
  const near = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const far = Math.sqrt(dx * dx + ey * ey + dz * dz);
  const nearer = near <= far;
  const v = copyAt(s, x, nearer ? y : -y, z);
  const out = (nearer ? far : near) - (n[26] ?? 0);
  const least = out > 0 ? (n[27] ?? 0) * out : s.inside ? out : Number.NEGATIVE_INFINITY;
  return least >= v ? v : Math.min(v, copyAt(s, x, nearer ? -y : y, z));
}
