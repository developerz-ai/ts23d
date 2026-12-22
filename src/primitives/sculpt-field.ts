// A ready-made field as a sculpt edit (`{ field, bounds }`, e.g. `visualHull(...)`): clamped to
// its bounds box (max with the box distance), so the box bounds the value whatever the field does
// (sculpt-span.ts), and mirrored across y = 0 when the edit mirrors.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { invalid } from './check.ts';
import type { SculptFieldEdit } from './sculpt-edit.ts';
import { boxDistance, boxSpan, lipschitzSpan, type SpanOf } from './sculpt-span.ts';

/**
 * A field edit's field, clamped and maybe mirrored, plus its bounds over a cube. The value is the
 * lesser of the two copies: once the first is ≤ `enough` the second is not asked.
 */
export function fieldShape(
  e: SculptFieldEdit,
  mirror: boolean,
  where: string,
): { field: (p: Vec3, enough?: number) => number; span: SpanOf } {
  const f = e.field;
  const [lo, hi] = e.bounds;
  if (
    ![0, 1, 2].every(
      (i) => Number.isFinite(lo[i]) && Number.isFinite(hi[i]) && (lo[i] ?? 0) < (hi[i] ?? 0),
    )
  )
    invalid(
      `${where}: bounds are not a finite [min, max] box`,
      'pass bounds: [[x0, y0, z0], [x1, y1, z1]] with min < max',
    );
  if (e.lipschitz !== undefined && !(e.lipschitz >= 0 && Number.isFinite(e.lipschitz)))
    invalid(
      `${where}: lipschitz is ${e.lipschitz}`,
      'give a proven bound on |∇field| (1 for an exact distance), or leave it out',
    );
  const [cx, cy, cz] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const [hx, hy, hz] = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
  const box = (x: number, y: number, z: number): number =>
    boxDistance(Math.abs(x - cx) - hx, Math.abs(y - cy) - hy, Math.abs(z - cz) - hz);
  const q: [number, number, number] = [0, 0, 0];
  const one = (b: number, x: number, y: number, z: number): number => {
    q[0] = x;
    q[1] = y;
    q[2] = z;
    return Math.max(b, f(q));
  };
  const shape = mirror
    ? (p: Vec3, enough = Number.NEGATIVE_INFINITY): number => {
        const x = p[0];
        const y = p[1];
        const z = p[2];
        const near = box(x, y, z);
        const far = box(x, -y, z);
        // The copy whose box is nearer first; the other is ≥ its box, so past that it cannot win.
        const flip = far < near;
        const v = flip ? one(far, x, -y, z) : one(near, x, y, z);
        const other = flip ? near : far;
        return other > v || v <= enough ? v : Math.min(v, one(other, x, flip ? y : -y, z));
      }
    : (p: Vec3): number => one(box(p[0], p[1], p[2]), p[0], p[1], p[2]);
  const c: Vec3 = [cx, cy, cz];
  const h: Vec3 = [hx, hy, hz];
  const size = dmath.hypot(hx, hy, hz) + Math.abs(cx) + Math.abs(cy) + Math.abs(cz);
  const outside = boxSpan(c, h, mirror, size);
  if (e.lipschitz === undefined) return { field: shape, span: outside };
  // max(box, field) is as steep as the steeper of the two; the box bounds it from below as well.
  const inside = lipschitzSpan(shape, Math.max(1, e.lipschitz), size);
  return {
    field: shape,
    span: (at, a, out) => {
      outside(at, a, out);
      const { lo: apart } = out;
      inside(at, a, out);
      out.lo = Math.max(apart, out.lo);
    },
  };
}
