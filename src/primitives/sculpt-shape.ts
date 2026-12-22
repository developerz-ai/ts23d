// One sculpt shape edit → the numbers its distance is computed from (sculpt-solid.ts), its
// bounding sphere and its bounds over a cube (sculpt-span.ts).

import { dmath, type Vec3 } from '../core/index.ts';
import { invalid } from './check.ts';
import type { SculptShapeEdit } from './sculpt-edit.ts';
import { SHAPE, type Solid, solidAt } from './sculpt-solid.ts';
import { ellipsoidSpan, lipschitzSpan, type Span, type SpanOf, spanPad } from './sculpt-span.ts';

type Matrix = readonly [number, number, number, number, number, number, number, number, number];

const dims = (e: SculptShapeEdit): Vec3 => {
  if (typeof e.size === 'number') return [e.size, e.size, e.size];
  const [a, b, c] = e.size;
  return [a, b, c ?? b];
};

/** R = Rz · Ry · Rx, row-major; a shape's local point is Rᵀ (p − at). */
function rotation(e: SculptShapeEdit): Matrix {
  const [rx, ry, rz] = (e.rotate ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const [cx, sx, cy, sy, cz, sz] = [
    dmath.cos(rx ?? 0),
    dmath.sin(rx ?? 0),
    dmath.cos(ry ?? 0),
    dmath.sin(ry ?? 0),
    dmath.cos(rz ?? 0),
    dmath.sin(rz ?? 0),
  ];
  return [
    cz * cy,
    cz * sy * sx - sz * cx,
    cz * sy * cx + sz * sx,
    sz * cy,
    sz * sy * sx + cz * cx,
    sz * sy * cx - cz * sx,
    -sy,
    cy * sx,
    cy * cx,
  ];
}

/** The checked edit as numbers. */
export function sculptShape(e: SculptShapeEdit, i: number, mirrorAll: boolean): Solid {
  const [a, b, c] = dims(e);
  const where = `sculpt edit ${i} (${e.shape})`;
  if (![a, b, c].every((x) => Number.isFinite(x) && x > 0))
    invalid(`${where}: size has a value ≤ 0`, 'give every size component in metres, > 0');
  if (![...e.at, ...(e.to ?? []), ...(e.rotate ?? [])].every(Number.isFinite))
    invalid(
      `${where}: at, to or rotate is not finite`,
      'give at and to as [x, y, z] in metres, rotate in degrees',
    );
  if (!((e.round ?? 0) >= 0))
    invalid(`${where}: round is ${e.round}`, 'use an edge radius ≥ 0 m, e.g. round: 0.005');
  if ((e.shape === 'capsule' || e.shape === 'roundCone') && !e.to)
    invalid(`${where}: ${e.shape} needs \`to\``, 'add to: [x, y, z], the far end');
  const power = e.power ?? 4;
  if (e.shape === 'superellipsoid' && !(power >= 2 && Number.isFinite(power)))
    invalid(`${where}: power is ${power}`, 'use power ≥ 2 (2 = ellipsoid, 4 = rounded box)');
  const to = e.to ?? e.at;
  const [dx, dy, dz] = [to[0] - e.at[0], to[1] - e.at[1], to[2] - e.at[2]];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const axis = len > 0 ? [dx / len, dy / len, dz / len] : [0, 0, 1];
  // A box is measured from its middle.
  const own =
    e.shape === 'roundBox'
      ? [a / 2, b / 2, c / 2, Math.min(e.round ?? 0, a / 2, b / 2, c / 2)]
      : [a, b, c, power];
  const { c: middle, r, scale, inside } = shapeSphere(e);
  return {
    kind: SHAPE[e.shape],
    turned: e.rotate?.some((d) => d !== 0) ?? false,
    mirror: e.mirror ?? mirrorAll,
    inside,
    n: Float64Array.from([
      ...e.at,
      ...rotation(e),
      ...own,
      dx,
      dy,
      dz,
      len,
      ...axis,
      ...middle,
      r,
      scale,
    ]),
  };
}

/**
 * A sphere the shape lies in, and how its field compares with the distance to it: every shape's
 * value v satisfies v ≥ scale · (|p − centre| − radius) outside the sphere (scale 1 = exact SDFs;
 * the ellipsoid approximation only guarantees (r_min / r_max)², and nothing inside its sphere).
 */
export function shapeSphere(e: SculptShapeEdit): {
  c: Vec3;
  r: number;
  scale: number;
  inside: boolean;
} {
  const [a, b, c] = dims(e);
  const to = e.to ?? e.at;
  const centre: Vec3 =
    e.shape === 'capsule' || e.shape === 'roundCone'
      ? [(e.at[0] + to[0]) / 2, (e.at[1] + to[1]) / 2, (e.at[2] + to[2]) / 2]
      : e.at;
  const r =
    e.shape === 'sphere'
      ? a
      : e.shape === 'ellipsoid'
        ? Math.max(a, b, c)
        : e.shape === 'superellipsoid'
          ? dmath.hypot(a, b, c)
          : e.shape === 'roundCone'
            ? dmath.hypot(to[0] - e.at[0], to[1] - e.at[1], to[2] - e.at[2]) / 2 + Math.max(a, b)
            : e.shape === 'roundBox'
              ? dmath.hypot(a, b, c) / 2
              : e.shape === 'cone'
                ? c + Math.max(a, b) // loose but unchanged: it also sets the grid bounds
                : e.shape === 'torus'
                  ? a + b
                  : a + dmath.hypot(to[0] - e.at[0], to[1] - e.at[1], to[2] - e.at[2]) / 2;
  // Superellipsoid: on a ray from the centre the field grows by min(a,b,c) per unit of gauge, so
  // v ≥ (min / r) · (|p − c| − r) outside the sphere (the surface lies within it, |x| ≤ hypot).
  const ell = e.shape === 'ellipsoid';
  const sup = e.shape === 'superellipsoid';
  const lo = Math.min(a, b, c);
  return {
    c: centre,
    r,
    scale: ell ? dmath.pow(lo / r, 2) : sup ? lo / r : 1,
    inside: !ell && !sup,
  };
}

/** Bounds of the (mirrored) shape over a cube: all but the ellipsoid are 1-Lipschitz. */
export function shapeSpan(e: SculptShapeEdit, s: Solid): SpanOf {
  const { c: sc, r: sr } = shapeSphere(e);
  const size = sr + Math.abs(sc[0]) + Math.abs(sc[1]) + Math.abs(sc[2]);
  if (e.shape !== 'ellipsoid') return lipschitzSpan((p) => solidAt(s, p[0], p[1], p[2]), 1, size);
  const radii = dims(e);
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = rotation(e);
  // Half extents of a turned unit cube along the local axes.
  const ex = Math.abs(m0) + Math.abs(m3) + Math.abs(m6);
  const ey = Math.abs(m1) + Math.abs(m4) + Math.abs(m7);
  const ez = Math.abs(m2) + Math.abs(m5) + Math.abs(m8);
  const side = (x: number, y: number, z: number, a: number, pad: number, out: Span): void => {
    const wx = x - sc[0];
    const wy = y - sc[1];
    const wz = z - sc[2];
    ellipsoidSpan(
      [m0 * wx + m3 * wy + m6 * wz, m1 * wx + m4 * wy + m7 * wz, m2 * wx + m5 * wy + m8 * wz],
      [ex * a, ey * a, ez * a],
      radii,
      pad,
      out,
    );
  };
  return (c, a, out) => {
    const pad = spanPad(c, a, size);
    side(c[0], c[1], c[2], a, pad, out);
    if (s.mirror) {
      const { lo, hi } = out;
      side(c[0], -c[1], c[2], a, pad, out);
      out.lo = Math.min(lo, out.lo);
      out.hi = Math.min(hi, out.hi);
      out.near = out.lo;
      out.far = out.hi;
    }
    out.at = solidAt(s, c[0], c[1], c[2]);
  };
}
