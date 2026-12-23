// Exact point↔triangle distance (Ericson, Real-Time Collision Detection §5.1.5), scalar and
// allocation-free for the QA hot path (TriangleBvh.nearest), plus the Vec3 convenience form.

import type { Vec3 } from '../core/index.ts';

/** Distance from p to triangle abc (Ericson, Real-Time Collision Detection §5.1.5). */
export const pointTriangleDistance = (p: Vec3, a: Vec3, b: Vec3, c: Vec3): number =>
  pointTriDist(p[0], p[1], p[2], a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);

/** Scalar, allocation-free `pointTriangleDistance`. */
export const pointTriDist = (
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
): number => Math.sqrt(pointTriDist2(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz));

const len2 = (x: number, y: number, z: number): number => x * x + y * y + z * z;

/** Squared sine of the angle at a corner under which the shares of the corners are too coarse: their
 *  error is a rounding over this, times the length of the sides. At 3 · 10⁻⁴ of a radian it is a
 *  billionth. */
const THIN = 1e-7;
/** The same for a triangle that is a line: a normal of one that thin is rounding too. */
const LINE = 1e-28;

/** Squared distance from p to the segment ab, or to its one point. */
function segDist2(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
  const l = len2(dx, dy, dz);
  const t = l > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l : 0;
  const s = Math.min(1, Math.max(0, t));
  return len2(px - (ax + dx * s), py - (ay + dy * s), pz - (az + dz * s));
}

/** Squared distance from p to a triangle too thin for the shares of its corners: how far p stands
 *  over the face when all three sides have it on the inner hand, else the distance to a side. */
function thinDist2(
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
): number {
  const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
  const [vx, vy, vz] = [cx - ax, cy - ay, cz - az];
  const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const n = len2(nx, ny, nz);
  /** The side from (x, y, z) along (dx, dy, dz) has p on the hand the face is on. */
  const inside = (x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean => {
    const [qx, qy, qz] = [px - x, py - y, pz - z];
    return nx * (dy * qz - dz * qy) + ny * (dz * qx - dx * qz) + nz * (dx * qy - dy * qx) >= 0;
  };
  if (
    n > LINE * len2(ux, uy, uz) * len2(vx, vy, vz) &&
    inside(ax, ay, az, ux, uy, uz) &&
    inside(bx, by, bz, cx - bx, cy - by, cz - bz) &&
    inside(cx, cy, cz, -vx, -vy, -vz)
  ) {
    const over = nx * (px - ax) + ny * (py - ay) + nz * (pz - az);
    return (over * over) / n;
  }
  return Math.min(
    segDist2(px, py, pz, ax, ay, az, bx, by, bz),
    segDist2(px, py, pz, ax, ay, az, cx, cy, cz),
    segDist2(px, py, pz, bx, by, bz, cx, cy, cz),
  );
}

/** `pointTriDist` before its square root: what a nearest-triangle search compares (the QA hot
 *  path; √ keeps order, so the root of the least square is the least distance, bit for bit). */
export function pointTriDist2(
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
): number {
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az;
  const acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return len2(apx, apy, apz);
  const bpx = px - bx,
    bpy = py - by,
    bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return len2(bpx, bpy, bpz);
  const vc = d1 * d4 - d3 * d2;
  // d1 − d3 is the side's length squared: 0 where two corners are one, which has no such side.
  if (vc <= 0 && d1 >= 0 && d3 <= 0 && d1 > d3) {
    const t = d1 / (d1 - d3);
    return len2(px - (ax + abx * t), py - (ay + aby * t), pz - (az + abz * t));
  }
  const cpx = px - cx,
    cpy = py - cy,
    cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return len2(cpx, cpy, cpz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const t = d2 / (d2 - d6);
    return len2(px - (ax + acx * t), py - (ay + acy * t), pz - (az + acz * t));
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return len2(px - (bx + (cx - bx) * t), py - (by + (cy - by) * t), pz - (bz + (cz - bz) * t));
  }
  const area = va + vb + vc;
  if (!(area > THIN * len2(abx, aby, abz) * len2(acx, acy, acz)))
    return thinDist2(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz);
  const den = 1 / area;
  const v = vb * den;
  const w = vc * den;
  return len2(
    px - (ax + abx * v + acx * w),
    py - (ay + aby * v + acy * w),
    pz - (az + abz * v + acz * w),
  );
}
