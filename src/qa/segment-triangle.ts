// Exact distance from a segment to one triangle, scalar and allocation-free: 0 where it passes
// through (Möller–Trumbore), else the least of its two ends to the face and of the segment to the
// three sides (Ericson, Real-Time Collision Detection §5.1.9). The QA hot path of
// segment-contact.ts.

import type { Vec3 } from '../core/index.ts';
import { pointTriDist } from './point-triangle.ts';

/** Least sin² of a triangle's corner for its plane to be trusted: a sliver's normal is noise. */
const FLAT = 1e-10;
/** Rounding room of the plane reject, metres. */
const HAIR = 1e-8;

/** Where along the segment (0..1) the last distance was measured. */
let along = 0;

/** Where along the segment (0..1) the last `segmentTriangle` was measured. */
export const alongSegment = (): number => along;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Distance between segments p1 → q1 and p2 → q2; sets `along` on the first. */
function segmentSegment(
  p1x: number,
  p1y: number,
  p1z: number,
  d1x: number,
  d1y: number,
  d1z: number,
  p2x: number,
  p2y: number,
  p2z: number,
  q2x: number,
  q2y: number,
  q2z: number,
): number {
  const d2x = q2x - p2x;
  const d2y = q2y - p2y;
  const d2z = q2z - p2z;
  const rx = p1x - p2x;
  const ry = p1y - p2y;
  const rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  const c = d1x * rx + d1y * ry + d1z * rz;
  const TINY = 1e-18;
  let s = 0;
  let t = 0;
  if (a <= TINY) t = e <= TINY ? 0 : clamp01(f / e);
  else if (e <= TINY) s = clamp01(-c / a);
  else {
    const b = d1x * d2x + d1y * d2y + d1z * d2z;
    const den = a * e - b * b;
    // Parallel segments: any point of the first will do, the clamps below find its partner.
    s = den > 1e-12 * a * e ? clamp01((b * f - c * e) / den) : 0;
    t = (b * s + f) / e;
    if (t < 0) {
      t = 0;
      s = clamp01(-c / a);
    } else if (t > 1) {
      t = 1;
      s = clamp01((b - c) / a);
    }
  }
  along = s;
  const x = rx + d1x * s - d2x * t;
  const y = ry + d1y * s - d2y * t;
  const z = rz + d1z * s - d2z * t;
  return Math.sqrt(x * x + y * y + z * z);
}

/** Distance from segment p → q to the triangle at `T[o..o+9)`: 0 when it passes through, Infinity
 *  when it stays on one side of the triangle's plane, farther than `lim`. Sets `along` to where
 *  on the segment that is. */
export function segmentTriangle(p: Vec3, q: Vec3, T: Float32Array, o: number, lim: number): number {
  const [px, py, pz] = p;
  const [qx, qy, qz] = q;
  const dx = qx - px;
  const dy = qy - py;
  const dz = qz - pz;
  const ax = T[o] ?? 0;
  const ay = T[o + 1] ?? 0;
  const az = T[o + 2] ?? 0;
  const bx = T[o + 3] ?? 0;
  const by = T[o + 4] ?? 0;
  const bz = T[o + 5] ?? 0;
  const cx = T[o + 6] ?? 0;
  const cy = T[o + 7] ?? 0;
  const cz = T[o + 8] ?? 0;
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const from = (px - ax) * nx + (py - ay) * ny + (pz - az) * nz;
  const to = (qx - ax) * nx + (qy - ay) * ny + (qz - az) * nz;
  const e1 = e1x * e1x + e1y * e1y + e1z * e1z;
  const e2 = e2x * e2x + e2y * e2y + e2z * e2z;
  const n2 = nx * nx + ny * ny + nz * nz;
  if (from > 0 === to > 0 && n2 > FLAT * e1 * e2) {
    const nearer = Math.min(Math.abs(from), Math.abs(to));
    if (nearer * nearer > (lim + HAIR) * (lim + HAIR) * n2) return Infinity;
  }
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  const scale = (dx * dx + dy * dy + dz * dz) * e1 * e2;
  // Not parallel to the face (and neither is degenerate): does the segment pass through it?
  if (det * det > 1e-18 * scale) {
    const sx = px - ax;
    const sy = py - ay;
    const sz = pz - az;
    const u = (sx * hx + sy * hy + sz * hz) / det;
    if (u >= 0 && u <= 1) {
      const rx = sy * e1z - sz * e1y;
      const ry = sz * e1x - sx * e1z;
      const rz = sx * e1y - sy * e1x;
      const v = (dx * rx + dy * ry + dz * rz) / det;
      const t = (e2x * rx + e2y * ry + e2z * rz) / det;
      if (v >= 0 && u + v <= 1 && t >= 0 && t <= 1) {
        along = t;
        return 0;
      }
    }
  }
  let best = pointTriDist(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz);
  let at = 0;
  const end = pointTriDist(qx, qy, qz, ax, ay, az, bx, by, bz, cx, cy, cz);
  if (end < best) [best, at] = [end, 1];
  const ab = segmentSegment(px, py, pz, dx, dy, dz, ax, ay, az, bx, by, bz);
  if (ab < best) [best, at] = [ab, along];
  const bc = segmentSegment(px, py, pz, dx, dy, dz, bx, by, bz, cx, cy, cz);
  if (bc < best) [best, at] = [bc, along];
  const ca = segmentSegment(px, py, pz, dx, dy, dz, cx, cy, cz, ax, ay, az);
  if (ca < best) [best, at] = [ca, along];
  along = at;
  return best;
}
