// Which side of a triangle the eye sees, for double-sided shading. An interpolated normal can tip
// past 90° from the eye on a grazing triangle that faces it, so it cannot answer this alone (lit
// as its back face, such a pixel prints a black line along a fold, D610). The triangle's own
// normal answers; the vertex normals only say which of its two sides is "front", so a mesh wound
// against its normals still shades right.

/**
 * Two surfaces nearer to one another than this share of their distance lie in one place: well above
 * the rounding of 32-bit positions and depths, far under any wall. Of a sheet built `doubleSided`
 * (two triangles in one place, one turned) every renderer shows the side turned to the eye, as an
 * engine that culls does; left to rounding, each pixel would pick its own (stripes).
 */
export const ONE_PLACE = 1e-6;

/** cos² of the angle, about half a degree, within which two triangles are parallel. */
const PARALLEL = 1 - 1e-4;

/** True when triangles (a, b, c) of `P` and (d, e, f) of `Q` look in opposite directions; the
 *  corners are offsets of x, y, z triples. */
export function opposed(
  P: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
  Q: ArrayLike<number>,
  d: number,
  e: number,
  f: number,
): boolean {
  const n = normalOf(P, a, b, c);
  const m = normalOf(Q, d, e, f);
  const dot = n[0] * m[0] + n[1] * m[1] + n[2] * m[2];
  const nn = n[0] * n[0] + n[1] * n[1] + n[2] * n[2];
  const mm = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  return dot < 0 && dot * dot >= PARALLEL * nn * mm;
}

function normalOf(P: ArrayLike<number>, a: number, b: number, c: number): [number, number, number] {
  const [ax, ay, az] = [P[a] ?? 0, P[a + 1] ?? 0, P[a + 2] ?? 0];
  const [ux, uy, uz] = [(P[b] ?? 0) - ax, (P[b + 1] ?? 0) - ay, (P[b + 2] ?? 0) - az];
  const [vx, vy, vz] = [(P[c] ?? 0) - ax, (P[c + 1] ?? 0) - ay, (P[c + 2] ?? 0) - az];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/**
 * True when the eye looks at the side of triangle (ia, ib, ic) opposite the shading normal `n`.
 * `ia`, `ib`, `ic` are offsets into `P` (x, y, z triples); `v` points from the surface to the eye.
 */
export function seenFromBehind(
  P: ArrayLike<number>,
  ia: number,
  ib: number,
  ic: number,
  nx: number,
  ny: number,
  nz: number,
  vx: number,
  vy: number,
  vz: number,
): boolean {
  const ax = P[ia] ?? 0;
  const ay = P[ia + 1] ?? 0;
  const az = P[ia + 2] ?? 0;
  const e1x = (P[ib] ?? 0) - ax;
  const e1y = (P[ib + 1] ?? 0) - ay;
  const e1z = (P[ib + 2] ?? 0) - az;
  const e2x = (P[ic] ?? 0) - ax;
  const e2y = (P[ic + 1] ?? 0) - ay;
  const e2z = (P[ic + 2] ?? 0) - az;
  const gx = e1y * e2z - e1z * e2y;
  const gy = e1z * e2x - e1x * e2z;
  const gz = e1x * e2y - e1y * e2x;
  const toNormal = gx * nx + gy * ny + gz * nz;
  const toEye = gx * vx + gy * vy + gz * vz;
  return toNormal < 0 ? toEye > 0 : toEye < 0;
}
